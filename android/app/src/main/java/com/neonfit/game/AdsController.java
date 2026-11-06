package com.neonfit.game;

import android.app.Activity;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.FrameLayout;

import androidx.annotation.NonNull;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdListener;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.AgeRestrictedTreatment;
import com.google.android.gms.ads.RequestConfiguration;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

/** Native ads are isolated from the offline, origin-restricted game WebView. */
final class AdsController {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final long COOLDOWN_MS = 180_000L;
    private static final long MAX_AD_AGE_MS = 55 * 60_000L;
    private static final long RETRY_MS = 60_000L;
    private final Activity activity;
    private final SharedPreferences preferences;
    private final ConsentInformation consent;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final FrameLayout bannerHost;
    private AdView banner;
    private AdSize bannerSize;
    private int bannerWidthDp;
    private JavaScriptReplyProxy reply;
    private RewardedAd rewarded;
    private InterstitialAd interstitial;
    private boolean started, initialized, initializing, destroyed, resumed, showing;
    private boolean loadingRewarded, loadingInterstitial;
    private long rewardedAt, interstitialAt, retryRewardedAt, retryInterstitialAt;
    private int consentGeneration;

    AdsController(Activity activity, WebView webView, FrameLayout bannerHost) {
        this.activity = activity;
        this.bannerHost = bannerHost;
        // Keep a non-clickable gap above the ad and reserve its height while
        // loading/refreshing so the board does not move under a player's finger.
        bannerHost.setPadding(0, Math.round(12 * activity.getResources().getDisplayMetrics().density), 0, 0);
        bannerHost.addOnLayoutChangeListener((view, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom) -> resizeBanner());
        preferences = activity.getSharedPreferences("neonfit.ads.v1", Activity.MODE_PRIVATE);
        consent = UserMessagingPlatform.getConsentInformation(activity);
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        WebViewCompat.addWebMessageListener(webView, "NeonAdsBridge", Collections.singleton(ORIGIN),
                (view, message, sourceOrigin, isMainFrame, replyProxy) -> {
                    if (!isMainFrame || !ORIGIN.equals(sourceOrigin.toString()) || destroyed) return;
                    reply = replyProxy;
                    String data = message.getData();
                    if (data == null || data.length() > 4096) return;
                    try { handle(new JSONObject(data)); } catch (JSONException ignored) { /* Ignore invalid messages. */ }
                });
    }

    void start() {
        if (started || destroyed) return;
        // All audiences, including children and unknown ages, receive the same
        // child-safe inventory. Configure BEFORE SDK initialization or requests.
        MobileAds.setRequestConfiguration(MobileAds.getRequestConfiguration().toBuilder()
                .setAgeRestrictedTreatment(AgeRestrictedTreatment.CHILD)
                .setMaxAdContentRating(RequestConfiguration.MAX_AD_CONTENT_RATING_G)
                .build());
        started = true;
        // Sample ads are also used in signed Play test builds, independent of debuggability.
        if (BuildConfig.USE_TEST_ADS) initializeAds();
        consent.requestConsentInfoUpdate(activity, new ConsentRequestParameters.Builder()
                        .setTagForUnderAgeOfConsent(true).build(),
                () -> {
                    if (destroyed) return;
                    UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity, error -> {
                        if (destroyed) return;
                        initializeAds();
                        sendStatus();
                    });
                    sendStatus();
                }, error -> {
                    if (destroyed) return;
                    initializeAds(); // Only uses prior valid consent (or Google's sample ads).
                    sendStatus();
                });
        initializeAds();
    }

    private boolean mayRequestAds() { return started && (BuildConfig.USE_TEST_ADS || consent.canRequestAds()); }

    private void initializeAds() {
        if (destroyed || !mayRequestAds() || initialized || initializing) return;
        initializing = true;
        MobileAds.initialize(activity, status -> activity.runOnUiThread(() -> {
            if (destroyed) return;
            initializing = false;
            initialized = true;
            loadAds();
        }));
    }

    private void handle(JSONObject message) {
        String action = message.optString("action");
        String id = message.optString("id");
        String roundId = message.optString("roundId");
        if (("rewarded".equals(action) || "interstitial".equals(action) || "privacy".equals(action)) &&
                System.currentTimeMillis() > message.optLong("expiresAt", 0)) {
            result(id, "unavailable"); return;
        }
        switch (action) {
            case "ready":
            case "refresh":
                initializeAds(); loadAds(); sendStatus(); break;
            case "rewarded":
                if (validId(id) && validId(roundId)) showRewarded(id, roundId);
                break;
            case "interstitial":
                if (validId(id) && validId(roundId)) showInterstitial(id, roundId);
                break;
            case "privacy":
                if (validId(id)) showPrivacy(id);
                break;
            case "ackReward":
                JSONObject receipt = pendingReward();
                if (receipt != null && receipt.optString("token").equals(message.optString("token"))) {
                    preferences.edit().remove("pendingReward").commit();
                }
                break;
            default: break;
        }
    }

    private static boolean validId(String value) { return value.matches("[A-Za-z0-9_-]{1,80}"); }
    private boolean canShow() { return !destroyed && resumed && !showing && !activity.isFinishing() && mayRequestAds(); }
    private boolean fresh(long loadedAt) { return loadedAt > 0 && System.currentTimeMillis() - loadedAt < MAX_AD_AGE_MS; }

    private void loadAds() {
        if (destroyed || !resumed || !initialized || !mayRequestAds() || showing) return;
        loadBanner();
        long now = System.currentTimeMillis();
        int generation = consentGeneration;
        if (!fresh(rewardedAt)) rewarded = null;
        if (!fresh(interstitialAt)) interstitial = null;
        if (rewarded == null && !loadingRewarded && now >= retryRewardedAt) {
            loadingRewarded = true;
            RewardedAd.load(activity, BuildConfig.REWARDED_AD_UNIT, new AdRequest.Builder().build(), new RewardedAdLoadCallback() {
                @Override public void onAdLoaded(@NonNull RewardedAd ad) {
                    if (destroyed || generation != consentGeneration) return;
                    loadingRewarded = false;
                    if (mayRequestAds()) { rewarded = ad; rewardedAt = System.currentTimeMillis(); }
                    sendStatus();
                }
                @Override public void onAdFailedToLoad(@NonNull LoadAdError error) {
                    if (destroyed || generation != consentGeneration) return;
                    loadingRewarded = false;
                    retryRewardedAt = System.currentTimeMillis() + RETRY_MS;
                    sendStatus();
                    handler.postDelayed(AdsController.this::loadAds, RETRY_MS);
                }
            });
        }
        if (interstitial == null && !loadingInterstitial && now >= retryInterstitialAt) {
            loadingInterstitial = true;
            InterstitialAd.load(activity, BuildConfig.INTERSTITIAL_AD_UNIT, new AdRequest.Builder().build(), new InterstitialAdLoadCallback() {
                @Override public void onAdLoaded(@NonNull InterstitialAd ad) {
                    if (destroyed || generation != consentGeneration) return;
                    loadingInterstitial = false;
                    if (mayRequestAds()) { interstitial = ad; interstitialAt = System.currentTimeMillis(); }
                    sendStatus();
                }
                @Override public void onAdFailedToLoad(@NonNull LoadAdError error) {
                    if (destroyed || generation != consentGeneration) return;
                    loadingInterstitial = false;
                    retryInterstitialAt = System.currentTimeMillis() + RETRY_MS;
                    sendStatus();
                    handler.postDelayed(AdsController.this::loadAds, RETRY_MS);
                }
            });
        }
    }

    @SuppressWarnings("deprecation") // Compact adaptive size preserves space for the puzzle board.
    private void resizeBanner() {
        if (destroyed) return;
        float density = activity.getResources().getDisplayMetrics().density;
        int widthDp = (int) ((bannerHost.getWidth() - bannerHost.getPaddingLeft() - bannerHost.getPaddingRight()) / density);
        if (widthDp <= 0 || widthDp == bannerWidthDp) return;
        bannerWidthDp = widthDp;
        bannerSize = AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(activity, widthDp);
        ViewGroup.LayoutParams layout = bannerHost.getLayoutParams();
        layout.height = bannerSize.getHeightInPixels(activity) + bannerHost.getPaddingTop();
        bannerHost.setLayoutParams(layout);
        destroyBanner();
        loadBanner();
    }

    private void loadBanner() {
        if (destroyed || !initialized || !mayRequestAds() || !resumed || showing || banner != null || bannerSize == null) return;
        AdView view = new AdView(activity);
        banner = view;
        view.setAdUnitId(BuildConfig.BANNER_AD_UNIT);
        view.setAdSize(bannerSize);
        view.setAdListener(new AdListener() {
            @Override public void onAdLoaded() {
                if (banner == view && !destroyed) updateBannerVisibility();
            }
            @Override public void onAdFailedToLoad(@NonNull LoadAdError error) {
                // AdMob's Google-optimized refresh handles retries. Preserve
                // the slot instead of shifting gameplay or starting a request loop.
            }
        });
        bannerHost.addView(view, new FrameLayout.LayoutParams(
                bannerSize.getWidthInPixels(activity), bannerSize.getHeightInPixels(activity), Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL));
        view.loadAd(new AdRequest.Builder().build());
    }

    private void updateBannerVisibility() {
        if (banner == null) return;
        boolean visible = !destroyed && resumed && !showing && mayRequestAds();
        banner.setVisibility(visible ? View.VISIBLE : View.INVISIBLE);
        if (visible) banner.resume(); else banner.pause();
    }

    private void destroyBanner() {
        if (banner == null) return;
        bannerHost.removeView(banner);
        banner.destroy();
        banner = null;
    }

    private void setShowing(boolean value) {
        showing = value;
        updateBannerVisibility();
    }

    private void showRewarded(String id, String roundId) {
        if (!canShow() || rewarded == null || !fresh(rewardedAt) || pendingReward() != null || seen("rewardedRounds", roundId)) {
            result(id, "unavailable"); loadAds(); sendStatus(); return;
        }
        RewardedAd ad = rewarded; rewarded = null; setShowing(true);
        final boolean[] earned = {false};
        ad.setFullScreenContentCallback(new FullScreenContentCallback() {
            @Override public void onAdShowedFullScreenContent() { shown(id, "rewarded"); }
            @Override public void onAdDismissedFullScreenContent() { finish(id, earned[0] ? "rewarded" : "dismissed"); }
            @Override public void onAdFailedToShowFullScreenContent(@NonNull AdError error) { finish(id, "unavailable"); }
        });
        sendStatus();
        try {
            ad.show(activity, reward -> {
                // Still persist an earned reward if the game WebView was recreated.
                if (earned[0]) return;
                earned[0] = true;
                JSONObject receipt = object("roundId", roundId, "token", UUID.randomUUID().toString());
                // Write before notifying JS. A killed/recreated WebView can recover this receipt.
                SharedPreferences.Editor editor = preferences.edit().putString("pendingReward", receipt.toString());
                remember(editor, "rewardedRounds", roundId);
                editor.commit();
                send(object("type", "reward", "receipt", receipt));
            });
        } catch (RuntimeException error) { finish(id, "unavailable"); }
    }

    private void showInterstitial(String id, String roundId) {
        long elapsed = System.currentTimeMillis() - preferences.getLong("lastFullscreen", 0);
        if (!canShow() || interstitial == null || !fresh(interstitialAt) || elapsed < COOLDOWN_MS ||
                seen("rewardedRounds", roundId) || seen("interstitialRounds", roundId)) {
            result(id, "unavailable"); loadAds(); sendStatus(); return;
        }
        InterstitialAd ad = interstitial; interstitial = null; setShowing(true);
        ad.setFullScreenContentCallback(new FullScreenContentCallback() {
            @Override public void onAdShowedFullScreenContent() {
                SharedPreferences.Editor editor = preferences.edit();
                remember(editor, "interstitialRounds", roundId); editor.commit();
                shown(id, "interstitial");
            }
            @Override public void onAdDismissedFullScreenContent() { finish(id, "dismissed"); }
            @Override public void onAdFailedToShowFullScreenContent(@NonNull AdError error) { finish(id, "unavailable"); }
        });
        sendStatus();
        try { ad.show(activity); } catch (RuntimeException error) { finish(id, "unavailable"); }
    }

    private void shown(String id, String format) {
        preferences.edit().putLong("lastFullscreen", System.currentTimeMillis()).apply();
        send(object("type", "shown", "id", id, "format", format));
    }
    private void finish(String id, String status) {
        setShowing(false);
        result(id, status); loadAds(); sendStatus();
    }
    private void result(String id, String status) { send(object("type", "result", "id", id, "status", status)); }

    private void showPrivacy(String id) {
        if (destroyed || !resumed || showing || consent.getPrivacyOptionsRequirementStatus() != ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED) {
            result(id, "unavailable"); return;
        }
        setShowing(true);
        send(object("type", "shown", "id", id, "format", "privacy"));
        UserMessagingPlatform.showPrivacyOptionsForm(activity, error -> {
            if (destroyed) return;
            consentGeneration++;
            rewarded = null; interstitial = null;
            loadingRewarded = false; loadingInterstitial = false;
            retryRewardedAt = 0; retryInterstitialAt = 0;
            destroyBanner();
            setShowing(false);
            initializeAds(); loadAds(); sendStatus();
            result(id, error == null ? "dismissed" : "unavailable");
        });
    }

    private boolean seen(String key, String roundId) {
        return preferences.getStringSet(key, Collections.emptySet()).contains(roundId);
    }
    private void remember(SharedPreferences.Editor editor, String key, String roundId) {
        Set<String> rounds = new HashSet<>(preferences.getStringSet(key, Collections.emptySet()));
        // JS stores the permanent per-round guard; this bounds the native replay guard.
        if (rounds.size() >= 128) rounds.clear();
        rounds.add(roundId); editor.putStringSet(key, rounds);
    }
    private JSONObject pendingReward() {
        try {
            String saved = preferences.getString("pendingReward", null);
            return saved == null ? null : new JSONObject(saved);
        } catch (JSONException ignored) { return null; }
    }
    private void sendStatus() {
        send(object("type", "status", "rewardedReady", canShow() && rewarded != null && fresh(rewardedAt),
                "interstitialReady", canShow() && interstitial != null && fresh(interstitialAt),
                "privacyRequired", consent.getPrivacyOptionsRequirementStatus() == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED,
                "testAds", BuildConfig.USE_TEST_ADS, "pendingReward", pendingReward()));
    }
    private void send(JSONObject message) {
        if (destroyed || reply == null || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        try { reply.postMessage(message.toString()); } catch (RuntimeException ignored) { /* Retain any unacknowledged reward. */ }
    }
    private static JSONObject object(Object... pairs) {
        JSONObject result = new JSONObject();
        try { for (int i = 0; i < pairs.length; i += 2) result.put((String) pairs[i], pairs[i + 1]); }
        catch (JSONException error) { throw new IllegalArgumentException(error); }
        return result;
    }
    boolean isShowing() { return showing; }
    void onResume() { resumed = true; updateBannerVisibility(); loadAds(); sendStatus(); }
    void onPause() { resumed = false; updateBannerVisibility(); }
    void destroy() {
        destroyed = true; reply = null; rewarded = null; interstitial = null;
        destroyBanner();
        handler.removeCallbacksAndMessages(null);
    }
}
