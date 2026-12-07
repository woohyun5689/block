(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.NeonI18n = api;
    let storage;
    try { storage = root.localStorage; } catch { /* Storage can be blocked by the browser. */ }
    api.init(document, navigator, location, storage);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const STORAGE_KEY = 'neon-fit.language.v1';
  const languages = [
    { code: 'ko', name: '한국어', locale: 'ko-KR', logo: 'assets/neonfit-logo.png', cutPath: 'M80 582 L160 570 L320 547 L500 520 L700 505 L900 480 L1100 455 L1300 432 L1500 405 L1660 390' },
    { code: 'en', name: 'English', locale: 'en-US', logo: 'assets/neonfit-logo-en.png', cutPath: 'M80 620 L120 616 L400 585 L700 563 L1000 531 L1300 500 L1600 469 L1700 458' },
    { code: 'ja', name: '日本語', locale: 'ja-JP', logo: 'assets/neonfit-logo-ja.png', cutPath: 'M80 674 L120 668 L400 636 L700 599 L1000 569 L1300 529 L1600 486 L1700 468' },
    { code: 'zh-Hans', name: '简体中文', locale: 'zh-CN', logo: 'assets/neonfit-logo-zh-hans.png', cutPath: 'M80 637 L120 632 L400 604 L700 578 L1000 544 L1300 505 L1600 468 L1700 447' }
  ];
  // Korean source text is the fallback key. Placeholders are reordered per language.
  const messages = [
    ['쉬움', 'Easy', 'やさしい', '简单'],
    ['오리지널', 'Original', 'オリジナル', '原版'],
    ['난이도 선택', 'Choose difficulty', '難易度を選ぶ', '选择难度'],
    ['난이도', 'Difficulty', '難易度', '难度'],
    ['난이도 변경', 'Difficulty', '難易度変更', '切换难度'],
    ['챌린지 난이도', 'Challenge difficulty', 'チャレンジの難易度', '挑战难度'],
    ['클리어 목표', 'Clear goal', 'クリア条件', '通关目标'],
    ['정해진 배치 횟수 안에 목표를 달성하세요.', 'Meet the stage goals within the move limit.', '決められた手数内で目標を達成しましょう。', '在规定步数内完成目标。'],
    ['제한된 배치 안에 목표를 모두 달성하면 다음 스테이지가 열려요. 적은 배치로 깨면 별을 더 받아요.', 'Meet every goal within the move limit to unlock the next stage. Finish in fewer moves to earn more stars.', '手数内にすべての目標を達成すると次のステージが開きます。少ない手数でクリアするほど星が増えます。', '在步数限制内完成全部目标即可解锁下一关。通关所用步数越少，获得的星星越多。'],
    ['두 줄 지우기부터 콤보와 복합 목표까지', 'Start with two lines. Build up to combos and combined goals.', '2ライン消しから、コンボと複数の目標へ。', '从消除两条线开始，再挑战连击和组合目标。'],
    ['콤보와 함께 달성할 목표를 확인하고 다음 세트의 자리를 남겨 두세요.', 'Check the other goal before extending your combo, and leave room for the next set.', 'コンボと一緒に達成する目標を確認し、次のセットの場所を残しましょう。', '看清连击之外的目标，给下一组方块留出空间。'],
    ['보드를 비우며 줄·콤보·점수 목표에 도전해요', 'Empty the board and meet line, combo, or score goals.', '盤面を空にしながら、ライン・コンボ・スコアの目標に挑戦。', '清空棋盘，挑战消行、连击和分数目标。'],
    ['스테이지 {number} · {count} / {total} 클리어', 'Stage {number} · {count} / {total} cleared', 'ステージ{number} · {count} / {total}クリア', '第{number}关 · 已通关{count} / {total}'],
    ['{difficulty} 스테이지 {count}개를 모두 클리어했어요.', 'All {count} {difficulty} stages cleared.', '{difficulty}の全{count}ステージをクリアしました。', '已通关{difficulty}难度的全部{count}关。'],
    ['한 줄 지우기', 'Clear one line', '1ライン消す', '消除一条线'],
    ['한 줄 더 지우기', 'Clear one more line', 'あと1ライン消す', '再消除一条线'],
    ['줄 {count}개 지우기', 'Clear {count} lines', '{count}ライン消す', '消除{count}条线'],
    ['줄 {count}개 더 지우기', 'Clear {count} more lines', 'あと{count}ライン消す', '再消除{count}条线'],
    ['한 번에 {count}줄 지우기', 'Clear {count} lines at once', '同時に{count}ライン消す', '一次消除{count}条线'],
    ['콤보 {count}배 만들기', 'Reach a ×{count} combo', '{count}コンボを達成', '达到{count}倍连击'],
    ['총 {count}점 얻기', 'Reach {count} points', '合計{count}点に到達', '总分达到{count}分'],
    ['누적 {count}줄', '{count} lines total', '計{count}ライン', '累计{count}条线'],
    ['동시 {count}줄', '{count} lines at once', '同時に{count}ライン', '同时消除{count}条线'],
    ['{count}배 콤보', '×{count} combo', '{count}コンボ', '{count}倍连击'],
    ['{count}점', '{count} points', '{count}点', '{count}分'],
    ['보드의 블록 모두 지우기', 'Clear the whole board', '盤面をすべて空にする', '清空棋盘'],
    ['모든 목표를 달성했어요.', 'All goals complete.', 'すべての目標を達成しました。', '已完成全部目标。'],
    ['남은 목표 · {goals}', 'Goals left · {goals}', '残りの目標 · {goals}', '剩余目标 · {goals}'],
    ['{moves}회 안에 {goals}', '{moves} moves left · {goals}', '残り{moves}手 · {goals}', '剩余{moves}步 · {goals}'],
    ['첫 갈림길', 'The first fork', '最初の分かれ道', '第一处分岔'],
    ['세 블록 중 어느 것을 마지막에 놓을지 먼저 생각해 보세요.', 'Look at all three blocks. Which one will you need last?', '3つのブロックのうち、どれを最後に置くか考えてみましょう。', '看看这三块方块，想一想哪块要留到最后。'],
    ['빈 보드', 'An empty board', '空の盤面', '清空棋盘练习'],
    ['마지막 블록으로 어느 줄을 비울지 먼저 살펴보세요.', 'Which line could the last block clear?', '最後のブロックでどのラインを消すか考えましょう。', '先看看最后一块可以消除哪一行或哪一列。'],
    ['두 줄 한 번에', 'Two at once', '2ライン同時に', '一次两条线'],
    ['두 줄이 함께 찰 때까지 한쪽 빈칸을 남겨 두세요.', 'Leave a gap so both lines can be completed by the same block.', '1つのブロックで2ラインを同時に消せるよう、すき間を残しましょう。', '留出缺口，让同一块方块能同时补齐两条线。'],
    ['콤보 연습', 'Combo practice', 'コンボの練習', '连击练习'],
    ['지울 줄을 미리 찾아두고 차례로 완성하면 콤보가 올라가요.', 'Look for your next clear before finishing the current line to build a combo.', '次に消すラインを先に見つけて順に消すと、コンボが伸びます。', '先找好下一条要消除的线，依次补齐来连击。'],
    ['먼저 비운 줄을 다음 조각의 통로로 사용해 보세요.', 'Use the space from a cleared line for your next piece.', '消したラインの空間を次のピースに使いましょう。', '把消除一条线后腾出的空间留给下一块。'],
    ['넓은 조각', 'Wide pieces', '幅広のピース', '宽块拼合'],
    ['마지막 갈림길', 'The final fork', '最後の分かれ道', '最后的分岔'],
    ['지금 줄을 지우면 다음 블록은 어디에 놓을 수 있을까요?', 'If you clear a line now, where will the next block fit?', '今ラインを消すと、次のブロックはどこに置けるでしょうか。', '现在消除一条线后，下一块可以放在哪里？'],
    ['다음', 'Next', '次へ', '下一步'],
    ['재도전', 'Retry', '再挑戦', '重试'],
    ['목록', 'Stages', '一覧', '关卡'],
    ['개인정보처리방침', 'Privacy policy', 'プライバシーポリシー', '隐私政策'],
    ['닫기', 'Close', '閉じる', '关闭'],
    ['광고 보고 자르기 +1회', 'Watch ad · +1 cut', '広告を見てカット＋1回', '观看广告 · 切割+1次'],
    ['한 판에 한 번 사용할 수 있어요.', 'Available once per game.', '1ゲームにつき1回使えます。', '每局可使用一次。'],
    ['광고 개인정보 설정', 'Ad privacy choices', '広告のプライバシー設定', '广告隐私设置'],
    ['광고 여는 중…', 'Opening ad…', '広告を開いています…', '正在打开广告…'],
    ['지금은 광고를 사용할 수 없어요. 잠시 후 다시 확인해 주세요.', 'Ad unavailable. Please check again shortly.', '現在、広告を利用できません。しばらくしてからお試しください。', '广告暂不可用，请稍后再试。'],
    ['자르기 1회를 받았어요!', 'You received 1 extra cut!', 'カットを1回獲得しました！', '已获得1次额外切割！'],
    ['광고를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.', 'The ad could not load. Please try again later.', '広告を読み込めませんでした。しばらくしてからお試しください。', '广告加载失败，请稍后再试。'],
    ['보상을 받으려면 광고 시청을 완료해 주세요.', 'Finish watching the ad to receive the reward.', '報酬を受け取るには広告を最後までご覧ください。', '完整观看广告即可获得奖励。'],
    ['언어', 'Language', '言語', '语言'],
    ['언어 선택', 'Choose language', '言語を選択', '选择语言'],
    ['언어를 변경했어요.', 'Language updated.', '言語を変更しました。', '语言已更改。'],
    ['네온핏 — NEON FIT', 'NEON FIT', 'ネオンフィット — NEON FIT', '霓虹拼图 — NEON FIT'],
    ['네온핏 — 빛나는 유리 블록을 레이저로 잘라 맞추는 8×8 퍼즐. 클래식과 두 난이도의 챌린지 400개를 플레이하세요.', 'NEON FIT — Cut glowing glass blocks with a laser and fit them into an 8×8 puzzle. Play Classic or explore 400 challenges across two difficulty levels.', 'ネオンフィット — 光るガラスのブロックをレーザーで切ってはめる8×8パズル。クラシックと2つの難易度、全400ステージのチャレンジを楽しめます。', '霓虹拼图 — 用激光切开闪亮的玻璃方块，拼入8×8棋盘。畅玩经典模式，或挑战两种难度的400个关卡。'],
    ['한 번의 컷, 새로운 한 수.', 'One cut. A whole new move.', 'ひと切りで、次の一手。', '一刀切开，全新一步。'],
    ['게임 시작', 'Play', 'ゲームスタート', '开始游戏'],
    ['플레이 방법', 'How to play', '遊び方', '玩法说明'],
    ['빛을 자르고, 빈틈을 채우세요.', 'Cut the light. Fill the gaps.', '光を切って、すき間を埋めよう。', '切开光芒，填满空隙。'],
    ['모드 선택', 'Choose mode', 'モード選択', '选择模式'],
    ['플레이할 모드', 'Game modes', 'ゲームモード', '游戏模式'],
    ['클래식', 'Classic', 'クラシック', '经典'],
    ['끝없이 쌓고, 최고 기록에 도전', 'Keep building. Beat your best.', '積み重ねて、ハイスコアに挑戦', '不断拼放，挑战最高分'],
    ['최고 기록', 'Best score', 'ハイスコア', '最高分'],
    ['0점', '0 pts', '0点', '0分'],
    ['기본 컷 3회', 'Start with 3 cuts', 'カット3回でスタート', '初始3次切割'],
    ['시작', 'Start', 'スタート', '开始'],
    ['챌린지', 'Challenge', 'チャレンジ', '挑战'],
    ['200개 스테이지', '200 stages', '全200ステージ', '200个关卡'],
    ['· 배치 순서를 읽는 퍼즐', '· Plan every placement', '・置く順番がカギ', '· 规划放置顺序'],
    ['클리어', 'Cleared', 'クリア', '已通关'],
    ['★ 0 / 600 · 10개 챕터', '★ 0 / 600 · 10 chapters', '★ 0 / 600・全10チャプター', '★ 0 / 600 · 10个章节'],
    ['도전', 'Challenge', '挑戦', '挑战'],
    ['옵션', 'Options', 'オプション', '设置'],
    ['네온핏 게임', 'NEON FIT game', 'ネオンフィットのゲーム画面', '霓虹拼图游戏'],
    ['현재 챌린지', 'Current challenge', '現在のチャレンジ', '当前挑战'],
    ['스테이지', 'Stages', 'ステージ', '关卡'],
    ['남은 배치', 'Moves left', '残り手数', '剩余步数'],
    ['/ 9회', '/ 9 moves', '/ 9手', '/ 9步'],
    ['더 어려워진 새 퍼즐로 다시 시작해요. 획득한 별과 열린 스테이지는 그대로예요.', 'Restarting with a harder puzzle. Your stars and unlocked stages are kept.', '難易度を上げた新しいパズルで再スタートします。獲得した星と解放済みステージは引き継がれます。', '将从难度更高的新谜题重新开始。已获得的星星和已解锁的关卡都会保留。'],
    ['점수', 'Score', 'スコア', '分数'],
    ['현재 콤보 0', 'Current combo 0', '現在のコンボ0', '当前连击0'],
    ['8행 8열 게임판. 블록을 선택하고 방향키로 이동한 뒤 Enter로 배치하세요.', '8 by 8 board. Select a block, move with arrow keys, and press Enter to place it.', '8行8列のボード。ブロックを選び、矢印キーで移動してEnterで置きます。', '8行8列棋盘。选择方块，用方向键移动，按Enter放置。'],
    ['빛을 쌓아, 한 줄을 완성하세요.', 'Build with light. Complete a line.', '光を並べて、ラインを完成させよう。', '拼放光块，填满一行。'],
    ['아래 블록을 끌어다 놓으면 시작!', 'Drag a block onto the board to begin!', '下のブロックをドラッグしてスタート！', '拖动下方的方块即可开始！'],
    ['다음 블록', 'Next blocks', '次のブロック', '待放方块'],
    ['3개를 모두 놓으면 다음 세트', 'Place all 3 for the next set', '3個すべて置くと次のセットへ', '放完3块后获得新一组'],
    ['배치할 블록과 조각', 'Available blocks and pieces', '配置するブロックとピース', '可放置的方块与碎块'],
    ['블록 자르기 (C)', 'Cut a block (C)', 'ブロックをカット（C）', '切割方块（C）'],
    ['블록 자르기', 'Cut a block', 'ブロックをカット', '切割方块'],
    ['회', 'cuts', '回', '次'],
    ['블록을 끌어 놓거나 선택한 뒤 칸을 누르세요. 키보드: 1–9 블록 선택, 방향키 이동, Enter 배치, C 자르기, Esc 취소.', 'Drag a block, or select it and tap a cell. Keyboard: 1–9 to select, arrows to move, Enter to place, C to cut, Esc to cancel.', 'ブロックをドラッグするか、選んでからマスをタップします。キーボード：1〜9で選択、矢印で移動、Enterで配置、Cでカット、Escでキャンセル。', '拖动方块，或选中后点击格子。键盘：1–9选择，方向键移动，Enter放置，C切割，Esc取消。'],
    ['옵션 닫기', 'Close options', 'オプションを閉じる', '关闭设置'],
    ['효과음 켜기', 'Enable sound', '効果音をオン', '开启音效'],
    ['효과음 끄기', 'Mute sound', '効果音をオフ', '关闭音效'],
    ['효과음', 'Sound', '効果音', '音效'],
    ['꺼짐', 'Off', 'オフ', '关'],
    ['켜짐', 'On', 'オン', '开'],
    ['새 게임', 'New game', '新しいゲーム', '新游戏'],
    ['모드 선택으로 돌아가기', 'Back to mode selection', 'モード選択に戻る', '返回模式选择'],
    ['계속 플레이', 'Resume', 'プレイを続ける', '继续游戏'],
    ['플레이 방법 닫기', 'Close instructions', '遊び方を閉じる', '关闭玩法说明'],
    ['한 줄만 채우면, 팡!', 'Fill a line. Watch it glow!', '1列そろえて、パッと消そう！', '填满一行，闪亮消除！'],
    ['간단한 규칙으로 즐기는 나만의 블록 퍼즐.', 'Simple rules. Endless possibilities.', 'シンプルなルールで楽しむブロックパズル。', '规则简单，拼出无限可能。'],
    ['은 최고 기록에,', ' is all about beating your best, while', 'ではハイスコアを、', '模式挑战最高分，'],
    ['는 쉬움과 오리지널에 각각 200개의 퍼즐이 있어요. 제한된 배치 횟수 안에 모든 목표를 달성하면 성공! 적은 배치로 성공할수록 별을 더 받고, 다음 스테이지가 열려요. 클래식은 자르기 3회로 시작해요. 한 판에서 1,000점에 자르기 1회를 받고, 이후에는 2,000점을 더 모을 때마다 1회씩 받아요. 챌린지는 스테이지에 따라 0~2회입니다. 자르기는 배치 횟수를 쓰지 않지만, 잘린 조각은 놓을 때마다 한 번씩 사용해요. 모드를 전환해도 각 플레이는 따로 저장돼요.', ' offers 200 Easy and 200 Original puzzles. Meet every goal within the move limit to clear a stage! Use fewer moves to earn more stars and unlock the next stage. Classic starts with 3 cuts. In each game you earn one extra cut at 1,000 points, then one for every additional 2,000 points. Challenges allow 0–2 cuts, depending on the stage. Cutting uses no moves, but placing each piece counts as one move. Progress is saved separately for each mode.', 'には「やさしい」と「オリジナル」に各200ステージあります。手数の上限内にすべての目標を達成するとクリア！少ない手数ほど多くの星を獲得し、次のステージが解放されます。クラシックはカット3回で始まります。各ゲームで1,000点に達するとカットが1回増え、その後は2,000点を獲得するごとに1回増えます。チャレンジのカットはステージごとに0〜2回です。カット自体は手数を使いませんが、各ピースを置くたびに1手使います。進行状況はモードごとに保存されます。', '模式分为简单和原版两种难度，各有200关。在步数限制内完成全部目标即可通关！用更少的步数可获得更多星星，并解锁下一关。经典模式初始有3次切割。每局达到1,000分时获得1次额外切割，之后每再得2,000分获得1次。挑战模式每关有0～2次切割。切割本身不消耗步数，但每放置一块都算1步。两种模式的进度会分别保存。'],
    ['8×8 보드에 배치', 'Place blocks on the 8×8 board', '8×8のボードに置く', '在8×8棋盘上放置方块'],
    ['블록을 끌어 놓거나, 블록 선택 후 모양의 왼쪽 위가 올 칸을 누르세요. 회전하거나 겹쳐 놓을 수 없어요.', 'Drag a block onto the board, or select it and tap where its top-left corner should go. Blocks cannot rotate or overlap.', 'ブロックをドラッグするか、選んでから形の左上にあたるマスをタップします。回転や重ね置きはできません。', '拖动方块，或选中后点击其左上角应放置的格子。方块不能旋转或重叠。'],
    ['가로·세로 한 줄 완성', 'Complete a row or column', '縦・横のラインをそろえる', '填满任意一行或一列'],
    ['색에 상관없이 8칸을 채우면 줄이 사라져요. 동시에 여러 줄도 지울 수 있고, 남은 블록은 그대로 있어요.', 'Fill all 8 cells in a row or column, regardless of color, to clear it. Clear several lines at once; the remaining blocks stay in place.', '色に関係なく8マスそろえるとラインが消えます。複数のラインを同時に消すこともできます。残ったブロックは動きません。', '无论颜色，只要填满一行或一列的8格就能消除。可同时消除多行，剩余方块保持原位。'],
    ['연결선을 잘라 두 조각 만들기', 'Cut along a seam to make two pieces', 'つなぎ目を切って2つに分ける', '沿连接线切成两块'],
    ['‘블록 자르기’를 누르고 자를 블록을 고른 뒤, 블록 사이의 점선을 선택하세요. 선택한 가로·세로 연결선을 따라 정확히 두 조각으로 나뉘어요. 5칸 막대는 2칸과 3칸으로 나눌 수 있어요. 모든 칸과 방향은 그대로 유지됩니다. 클래식은 한 판의 총점이 1,000점, 3,000점, 5,000점, 7,000점에 도달할 때마다 자르기 1회를 받아요. 이후에도 2,000점마다 1회씩 받고, 새 판은 0점에서 다시 시작해요. 챌린지는 스테이지마다 정해진 0~2회이며, 확정할 때만 횟수를 사용해요.', 'Tap “Cut a block”, choose a block, then select a dotted seam. A horizontal or vertical cut splits it into exactly two pieces. For example, a 5-cell bar can become pieces of 2 and 3 cells. Every cell and its orientation are preserved. In Classic, earn one extra cut when your total score reaches 1,000, 3,000, 5,000, 7,000 and every 2,000 points after that. Each new game starts at zero. Challenges have a fixed allowance of 0–2 cuts. A cut is only spent when you confirm.', '「ブロックをカット」を押し、ブロックを選んでから点線のつなぎ目を選びます。縦か横の線に沿って、必ず2つのピースに分かれます。5マスの棒なら2マスと3マスに分けられます。マスの数と向きは変わりません。クラシックでは合計スコアが1,000点、3,000点、5,000点、7,000点に達するたびにカットが1回増えます。以降も2,000点ごとに1回増え、新しいゲームは0点から始まります。チャレンジはステージごとに0〜2回で、確定したときだけ消費します。', '点击“切割方块”，选择方块后，再选择方块之间的虚线。沿所选横向或纵向连接线，会恰好分成两块。例如，5格长条可以分成2格和3格。所有格子和方向都会保留。经典模式下，每局总分达到1,000、3,000、5,000、7,000分时各获得1次额外切割，之后每再得2,000分获得1次。新的一局从0分开始。挑战模式每关固定0～2次，只有确认切割时才消耗次数。'],
    ['모든 조각을 놓고 다음 세트로', 'Place every piece to get the next set', 'すべて置くと次のセットへ', '放完所有碎块，获得新一组'],
    ['잘린 조각까지 모두 놓으면 새 블록 3개가 나와요. 남은 컷 횟수로도 배치할 수 있는 조각을 만들 수 없으면 게임이 끝나요. 자르기 자체는 점수·콤보·배치 횟수를 바꾸지 않아요.', 'Place every block, including cut pieces, to receive 3 new blocks. The game ends when no piece can fit, even using your remaining cuts. Cutting itself does not change your score, combo, or move count.', '切ったピースもすべて置くと、新しいブロックが3個出てきます。残りのカットを使っても置けるピースを作れなくなるとゲーム終了です。カット自体ではスコア・コンボ・手数は変わりません。', '放完所有方块和切割后的碎块，会出现3个新方块。如果用尽剩余切割次数也无法得到可放置的碎块，游戏结束。切割本身不会改变分数、连击或步数。'],
    ['이 버전의 점수와 콤보', 'Scoring and combos', 'スコアとコンボの仕組み', '分数与连击规则'],
    ['배치한 칸당', 'For each cell placed:', '置いた1マスにつき', '每放置1格获得'],
    ['10점', '10 points', '10点', '10分'],
    ['100 × 동시에 지운 줄 수² × 현재 콤보', '100 × lines cleared at once² × current combo', '100 × 同時に消したライン数² × 現在のコンボ', '100 × 同时消除的行列数² × 当前连击'],
    ['. 보드를 전부 비우면', '. Clear the entire board for an extra', '。ボードをすべて空にすると、さらに', '。清空整个棋盘额外获得'],
    ['300점', '300 points', '300点', '300分'],
    ['을 더 받아요.', '.', '獲得できます。', '。'],
    ['줄을 지울 때마다 콤보가 1씩 증가해요. 줄을 지우지 않고 3번 연속 배치하면 콤보가 초기화돼요. 시간 제한은 없어요.', 'Each clearing move increases your combo by 1. Three consecutive placements without clearing a line reset it. There is no time limit.', 'ラインを消すたびにコンボが1増えます。ラインを消さずに3回続けて置くとリセットされます。時間制限はありません。', '每次消除时连击增加1。连续放置3次都没有消除，连击会重置。没有时间限制。'],
    ['Block Blast의 핵심 규칙을 참고한 독립 구현입니다. 점수와 블록 생성 방식은 이 버전의 자체 규칙이에요.', 'An independent game inspired by the core rules of Block Blast, with its own scoring and block generation rules.', 'Block Blastの基本ルールを参考にした独立作品です。スコアとブロック生成には独自のルールを使っています。', '本作参考Block Blast的核心规则独立制作，采用自己的计分和方块生成规则。'],
    ['공식 게임 설명 ↗', 'Original game description ↗', '元のゲームの説明 ↗', '原作游戏介绍 ↗'],
    ['좋아요, 시작할게요', 'Got it, let’s play', 'わかった、始めよう', '明白了，开始吧'],
    ['자르기 취소', 'Cancel cut', 'カットをキャンセル', '取消切割'],
    ['레이저 컷', 'Laser cut', 'レーザーカット', '激光切割'],
    ['자르고 싶은 연결선을 누르세요.', 'Tap the seam you want to cut.', '切りたいつなぎ目をタップ。', '点击要切开的连接线。'],
    ['두 조각의 모양을 미리 볼 수 있어요.', 'Preview both pieces before confirming.', '2つのピースの形を確認できます。', '确认前可预览两块的形状。'],
    ['자를 연결선 선택', 'Choose a seam to cut', '切るつなぎ目を選択', '选择切割连接线'],
    ['자른 뒤의 두 조각', 'Your two pieces', 'カット後の2ピース', '切割后的两块'],
    ['미리보기', 'Preview', 'プレビュー', '预览'],
    ['연결선을 눌러 결과를 확인하세요.', 'Tap a seam to preview the result.', 'つなぎ目をタップして結果を確認。', '点击连接线查看结果。'],
    ['확정할 때만 컷 1회를 사용해요.', 'Uses 1 cut only when confirmed.', '確定したときだけ1回消費します。', '确认时才消耗1次切割。'],
    ['취소', 'Cancel', 'キャンセル', '取消'],
    ['레이저 컷 · 1회', 'Cut · 1 use', 'カット・1回', '切割 · 1次'],
    ['연결선 다시 선택', 'Choose another cut', 'カット位置を選び直す', '重新选择切割线'],
    ['블록 선택', 'Pieces', 'ピース選択', '选择方块'],
    ['게임판', 'Board', 'ゲーム盤', '棋盘'],
    ['이전 조각', 'Previous pieces', '前のピース', '上一组方块'],
    ['다음 조각', 'Next pieces', '次のピース', '下一组方块'],
    ['{count}개 남음', '{count} left', '残り{count}個', '剩余{count}个'],
    ['목표', 'Goals', '目標', '目标'],
    ['도전 목표', 'Challenge goals', 'チャレンジ目標', '挑战目标'],
    ['이전 페이지', 'Previous page', '前のページ', '上一页'],
    ['다음 페이지', 'Next page', '次のページ', '下一页'],
    ['스테이지 페이지', 'Stage pages', 'ステージのページ', '关卡分页'],
    ['스테이지 선택 닫기', 'Close stage selection', 'ステージ選択を閉じる', '关闭关卡选择'],
    ['200개의 빛을 향해.', 'Chase all 200 lights.', '200の光を目指して。', '点亮200道光。'],
    ['20개씩, 10개의 챕터. 한 수씩 다음 도전을 열어보세요.', '10 chapters. 20 stages each. Unlock the next challenge, one move at a time.', '全10チャプター、各20ステージ。一手ずつ、次の挑戦へ。', '10个章节，每章20关。一步一步，解锁新的挑战。'],
    ['0 / 200 클리어', '0 / 200 cleared', '0 / 200 クリア', '已通关 0 / 200'],
    ['챕터 이동', 'Chapter navigation', 'チャプター移動', '章节导航'],
    ['이전 챕터', 'Previous chapter', '前のチャプター', '上一章'],
    ['챕터 선택', 'Choose chapter', 'チャプター選択', '选择章节'],
    ['다음 챕터', 'Next chapter', '次のチャプター', '下一章'],
    ['1 / 10 챕터', 'Chapter 1 / 10', 'チャプター 1 / 10', '第 1 / 10 章'],
    ['현재 도전', 'Current', '現在の挑戦', '当前挑战'],
    ['다음 도전', 'Next', '次の挑戦', '下一挑战'],
    ['선택한 챕터의 스테이지', 'Stages in the selected chapter', '選択中のチャプターのステージ', '所选章节的关卡'],
    ['다른 스테이지를 시작하면 현재 도전은 초기화돼요. 획득한 별과 클리어 기록은 유지됩니다.', 'Starting another stage resets the current challenge. Your stars and completed stages are kept.', '別のステージを始めると現在の挑戦はリセットされます。星とクリア記録は引き継がれます。', '开始其他关卡会重置当前挑战。已获得的星星和通关记录会保留。'],
    ['챌린지 결과 닫기', 'Close challenge results', 'チャレンジ結果を閉じる', '关闭挑战结果'],
    ['별 3개', '3 stars', '星3個', '3颗星'],
    ['스테이지 클리어!', 'Stage clear!', 'ステージクリア！', '关卡通关！'],
    ['사용한 배치', 'Moves used', '使った手数', '已用步数'],
    ['0회', '0 moves', '0手', '0步'],
    ['획득 점수', 'Points earned', '獲得スコア', '获得分数'],
    ['다음 스테이지', 'Next stage', '次のステージ', '下一关'],
    ['다시 도전', 'Retry', '再挑戦', '重试'],
    ['스테이지 선택', 'Choose stage', 'ステージ選択', '选择关卡'],
    ['새롭게 시작할까요?', 'Start a new game?', '新しく始めますか？', '开始新游戏？'],
    ['새 게임 시작', 'Start new game', '新しいゲームを始める', '开始新游戏'],
    ['결과 닫기', 'Close results', '結果を閉じる', '关闭结果'],
    ['멋진 한 판이었어요!', 'Nicely played!', 'ナイスプレイ！', '玩得漂亮！'],
    ['남은 블록을 놓을 공간이 없어요.', 'There’s no room for the remaining blocks.', '残りのブロックを置く場所がありません。', '没有空间放置剩余方块了。'],
    ['다음엔 더 높은 기록에 도전해 볼까요?', 'Ready to beat your score next time?', '次はもっと高いスコアを目指そう！', '下一局挑战更高分吧！'],
    ['이번 점수', 'Your score', '今回のスコア', '本局分数'],
    ['지운 줄', 'Lines cleared', '消したライン', '消除行列数'],
    ['최고 콤보', 'Best combo', '最高コンボ', '最高连击'],
    ['한 판 더 하기', 'Play again', 'もう一度プレイ', '再来一局'],
    ['교차하는 빛', 'Crossing Lights', '交差する光', '交错之光'],
    ['다음 수의 자리', 'Room for the Next Move', '次の一手の場所', '下一步的空间'],
    ['조각의 갈림길', 'Pieces at a Crossroads', 'ピースの分かれ道', '碎块的岔路'],
    ['콤보 회로', 'Combo Circuit', 'コンボ回路', '连击回路'],
    ['네온 격자', 'Neon Grid', 'ネオングリッド', '霓虹网格'],
    ['정밀 절단', 'Precision Cuts', '精密カット', '精准切割'],
    ['연쇄 반응', 'Chain Reaction', '連鎖反応', '连锁反应'],
    ['빛의 미로', 'Maze of Light', '光の迷路', '光之迷宫'],
    ['한계 돌파', 'Beyond the Limit', '限界突破', '突破极限'],
    ['마지막 빛', 'The Last Light', '最後の光', '最后之光'],
    ['중급', 'Intermediate', '中級', '中级'],
    ['상급', 'Advanced', '上級', '进阶'],
    ['고급', 'Hard', '難関', '高难'],
    ['전문가', 'Expert', 'エキスパート', '专家'],
    ['마스터', 'Master', 'マスター', '大师'],
    ['준비 배치로 길을 열고 교차하는 줄을 지우세요.', 'Set up your blocks to open paths and clear intersecting lines.', '準備の配置で道を開き、交差するラインを消そう。', '提前布局，打开通路，消除交叉的行列。'],
    ['지금의 빈칸보다 다음 블록이 들어갈 자리를 읽으세요.', 'Think beyond the empty cells: make room for the next block.', '今の空きマスだけでなく、次のブロックの場所を考えよう。', '不只看眼前的空格，还要为下一块预留位置。'],
    ['제한된 컷을 어디에 쓸지 먼저 계획하세요.', 'Plan where to spend your limited cuts.', '限られたカットをどこで使うか計画しよう。', '先规划好有限的切割次数该用在哪里。'],
    ['준비 배치 사이에서도 콤보를 이어가세요.', 'Keep your combo alive between setup moves.', '準備の配置の間もコンボをつなごう。', '在布局的同时保持连击。'],
    ['가로와 세로의 연쇄를 함께 설계하세요.', 'Plan chains of both horizontal and vertical clears.', '縦と横、両方の連鎖を組み立てよう。', '同时规划横向和纵向的连锁消除。'],
    ['두 조각의 쓰임을 모두 찾아야 하는 절단 퍼즐입니다.', 'Find a purpose for both pieces in these cutting puzzles.', '切った2つのピース、両方の使い道を見つけよう。', '切割后，两块都必须找到用武之地。'],
    ['여러 세트에 걸친 배치와 복합 목표에 도전하세요.', 'Plan across multiple sets and complete combined goals.', '複数のセットを見据えた配置と複合目標に挑もう。', '跨多组方块规划布局，完成组合目标。'],
    ['놓을 수 있는 자리 중 끝까지 이어지는 길을 찾으세요.', 'Find the placements that lead all the way to the finish.', '置ける場所の中から、最後までつながる道を探そう。', '在可放置的位置中，找出能走到最后的路线。'],
    ['두 번의 여유 안에 긴 연쇄를 완성하세요.', 'Complete a long chain with only two moves to spare.', '猶予は2手。長い連鎖を完成させよう。', '只有两步余量，完成漫长的连锁。'],
    ['절단, 준비 배치, 교차 클리어로 마지막 보드를 비우세요.', 'Use cuts, setup moves, and crossing clears to empty the final board.', 'カット、準備の配置、交差消しで最後のボードを空にしよう。', '运用切割、布局和交叉消除，清空最后的棋盘。'],
    ['교차 점화', 'Crossfire', '交差する火花', '交叉点亮'],
    ['두 수 앞의 빛', 'Two Moves Ahead', '二手先の光', '两步之外的光'],
    ['절단의 갈림길', 'Cutting Crossroads', 'カットの分かれ道', '切割的岔路'],
    ['연쇄 설계', 'Chain Blueprint', '連鎖の設計', '连锁设计'],
    ['빈 보드의 조건', 'A Clean Slate', '空のボードへの条件', '清空棋盘的条件'],
    ['막힌 길 열기', 'Open the Blocked Path', 'ふさがれた道を開く', '打开通路'],
    ['점수의 궤적', 'Score Trajectory', 'スコアの軌跡', '分数的轨迹'],
    ['네온 교향곡', 'Neon Symphony', 'ネオンシンフォニー', '霓虹交响曲'],
    ['챕터 피날레', 'Chapter Finale', 'チャプターフィナーレ', '章节终曲'],
    ['200번째 빛 · 최종 설계', 'Light 200 · Final Blueprint', '200番目の光・最後の設計', '第200道光 · 最终设计'],
    ['준비 배치와 교차 클리어로 보드를 비우세요.', 'Use setup moves and crossing clears to empty the board.', '準備の配置と交差消しでボードを空にしよう。', '通过布局和交叉消除，清空棋盘。'],
    ['컷 {count}회로 길을 열고 보드를 비우세요.', 'Cut budget: {count}. Open a path and clear the board.', 'カット{count}回で道を開き、ボードを空にしよう。', '用{count}次切割打开通路，清空棋盘。'],
    ['줄을 지우면 그 줄과 교차하는 블록의 자리가 열려요.', 'Clearing a line opens space for blocks that cross it.', 'ラインを消すと、そのラインに交差するブロックの場所が空きます。', '消除一条行列，会为与其交叉的方块腾出空间。'],
    ['바로 지워지지 않는 배치도 필요해요. 남은 두 블록의 자리를 먼저 보세요.', 'Some moves need to set up a later clear. Check where the other two blocks can go first.', 'すぐには消えない配置も必要です。残り2つのブロックの場所を先に確認しましょう。', '有时需要先布局，不能立即消除。先看看另外两块该放在哪里。'],
    ['자르기 전에 두 조각의 자리를 모두 확인하세요. 컷을 되돌릴 수는 없어요.', 'Check where both pieces will fit before cutting. Cuts cannot be undone.', '切る前に両方のピースの置き場所を確認しましょう。カットは取り消せません。', '切割前先确认两块都能放在哪里。切割无法撤销。'],
    ['준비 배치를 세 번 연속 하면 콤보가 끊겨요. 클리어를 사이에 넣어보세요.', 'Three setup moves in a row break your combo. Clear a line in between.', '準備の配置が3回続くとコンボが切れます。途中でラインを消しましょう。', '连续布局3步却不消除会中断连击，试着在中间安排一次消除。'],
    ['한 조각이라도 남으면 전체 비우기 목표를 달성할 수 없어요.', 'Even one cell left on the board prevents an all clear.', 'ボードに1マスでも残ると、全消しの目標は達成できません。', '棋盘上哪怕剩下1格，也无法完成全部清空目标。'],
    ['더블·트리플 클리어를 높은 콤보에 연결하면 점수가 크게 올라요.', 'Combine double or triple clears with a high combo for a big score.', '2列・3列同時消しを高いコンボにつなげると、スコアが大きく伸びます。', '在高连击时同时消除两行或三行，可以获得大量分数。'],
    ['다음 세트까지 이어질 공간을 남기고 모든 목표를 함께 확인하세요.', 'Leave room for the next set and keep every goal in mind.', '次のセットのための場所を残し、すべての目標を確認しましょう。', '为下一组预留空间，并兼顾所有目标。'],
    ['전체 비우기', 'All clear', '全消し', '全部清空'],
    ['줄 지우기', 'Clear lines', 'ライン消去', '消除行列'],
    ['한 번에 지운 줄', 'Lines in one move', '同時消去ライン', '单步消除行列'],
    ['보라', 'purple', '紫', '紫色'],
    ['시안', 'cyan', 'シアン', '青色'],
    ['핑크', 'pink', 'ピンク', '粉色'],
    ['라벤더', 'lavender', 'ラベンダー', '淡紫色'],
    ['파랑', 'blue', '青', '蓝色'],
    ['민트', 'mint', 'ミント', '薄荷绿'],
    ['저장소를 사용할 수 없어 새로고침하면 기록이 사라질 수 있어요.', 'Storage is unavailable. Reloading may lose your progress.', '保存機能を使えません。再読み込みすると記録が失われる場合があります。', '无法使用存储空间。刷新后进度可能丢失。'],
    ['{row}행 {col}열, {cell}', 'Row {row}, column {col}, {cell}', '{row}行{col}列、{cell}', '第{row}行第{col}列，{cell}'],
    ['{color} 블록', '{color} block', '{color}のブロック', '{color}方块'],
    ['빈칸', 'empty', '空きマス', '空格'],
    ['{slot}번 블록 사용 완료', 'Block {slot} used', 'ブロック{slot}は使用済み', '方块{slot}已使用'],
    ['{slot}번 {color} 블록, {rows}행 {cols}열 모양 {cells}칸{warning}', 'Block {slot}, {color}, size {rows} by {cols}, cells: {cells}{warning}', 'ブロック{slot}、{color}、{rows}行{cols}列の形、{cells}マス{warning}', '方块{slot}，{color}，{rows}行{cols}列，共{cells}格{warning}'],
    [', 현재 공간 부족', ', no space available', '、現在は置けません', '，当前空间不足'],
    ['공간 부족', 'No room', '置けません', '空间不足'],
    ['{count}개 남음 · 모두 놓으면 다음 세트', '{count} left · Place all for the next set', '残り{count}個・すべて置くと次へ', '剩余{count}块 · 放完后获得新一组'],
    ['클리어 최고점', 'Best clear', 'クリア最高点', '通关最高分'],
    ['현재 콤보 {count}', 'Current combo {count}', '現在のコンボ{count}', '当前连击{count}'],
    ['컷 없이 도전', 'No cuts', 'カットなし', '无切割挑战'],
    ['선택 취소', 'Cancel selection', '選択を解除', '取消选择'],
    ['컷 없이 도전하는 스테이지', 'This stage has no cuts', 'カットなしで挑むステージ', '本关无法切割'],
    ['자를 블록 선택 취소', 'Cancel block selection for cutting', 'カットするブロックの選択を解除', '取消选择切割方块'],
    ['{action}, {count}회 남음', '{action}, cuts left: {count}', '{action}、残り{count}回', '{action}，剩余{count}次'],
    ['이 스테이지는 자르기 없이 도전해요.', 'Complete this stage without cutting.', 'このステージはカットなしで挑みます。', '本关需在不切割的情况下完成。'],
    ['다음 자르기까지 {points}점', '{points} points to the next cut', '次のカットまであと{points}点', '距下次切割奖励还差{points}分'],
    ['챌린지 성공! 다음 스테이지에 도전해 보세요.', 'Challenge cleared! Try the next stage.', 'チャレンジ成功！次のステージに挑もう。', '挑战成功！试试下一关吧。'],
    ['배치 횟수를 모두 사용했어요. 다시 도전해 보세요.', 'Out of moves. Give it another try!', '手数を使い切りました。もう一度挑戦しよう。', '步数用完了，再挑战一次吧。'],
    ['더 놓을 수 있는 블록이 없어요. 다시 도전해 보세요.', 'No more blocks fit. Try again!', '置けるブロックがありません。もう一度挑戦しよう。', '没有可放置的方块了，再试一次吧。'],
    ['놓을 공간이 없어요. 새 게임으로 다시 도전하세요.', 'No room left. Start a new game to try again.', '置く場所がありません。新しいゲームで再挑戦しよう。', '没有空间了，开始新游戏再挑战吧。'],
    ['아래에서 자를 블록을 고르세요 · Esc로 취소', 'Choose a block below to cut · Esc to cancel', '下から切るブロックを選択・Escでキャンセル', '选择下方要切割的方块 · Esc取消'],
    ['아직 끝이 아니에요! 블록을 잘라 공간에 맞춰보세요.', 'You’re still in! Cut a block to fit the space.', 'まだ続けられます！カットしてすき間に合わせよう。', '还没结束！切开方块，试着填入空隙。'],
    ['/ {count}회', '/ {count} moves', '/ {count}手', '/ {count}步'],
    ['★ {count}개 획득 · 스테이지 버튼에서 다음 도전을 골라보세요.', '★ {count} earned · Choose your next challenge in Stages.', '★ {count}個獲得・ステージボタンから次の挑戦へ。', '获得★{count}颗 · 点击关卡按钮选择下一挑战。'],
    ['★★★ {moves}회 이내 · {subtitle}', '★★★ Within {moves} moves · {subtitle}', '★★★ {moves}手以内・{subtitle}', '★★★ {moves}步以内 · {subtitle}'],
    ['공간이 부족해요. ‘블록 자르기’로 모양을 바꿔보세요.', 'Not enough room. Try “Cut a block” to reshape it.', '場所が足りません。「ブロックをカット」で形を変えてみよう。', '空间不足，试试“切割方块”来改变形状。'],
    ['지금은 놓을 공간이 없어요. 다른 블록으로 줄을 비워보세요.', 'No room yet. Use another block to clear a line.', '今は置けません。別のブロックでラインを消してみよう。', '暂时没有空间，试着用其他方块消除一行。'],
    ['{slot}번 블록 선택. {message}', 'Block {slot} selected. {message}', 'ブロック{slot}を選択。{message}', '已选择方块{slot}。{message}'],
    ['보드에 배치하세요.', 'Place it on the board.', 'ボードに置いてください。', '请放到棋盘上。'],
    ['현재 놓을 공간이 없습니다.', 'There is currently no room for it.', '現在は置く場所がありません。', '当前没有可放置的空间。'],
    ['자를 블록을 선택하세요. 남은 컷 {count}회입니다.', 'Choose a block to cut. Cuts left: {count}.', '切るブロックを選んでください。残り{count}回です。', '请选择要切割的方块，剩余{count}次。'],
    ['이 블록에는 두 조각으로 나눌 연결선이 없어요.', 'This block has no seam that divides it into two pieces.', 'このブロックには2つに分けられるつなぎ目がありません。', '此方块没有能将它分成两块的连接线。'],
    ['열', 'columns', '列', '列'],
    ['행', 'rows', '行', '行'],
    ['{at}{unit}과 {next}{unit} 사이 연결선: {first}칸과 {second}칸으로 나누기', 'Seam between {unit} {at} and {next}: split into {first} and {second} cells', '{at}{unit}と{next}{unit}の間：{first}マスと{second}マスに分割', '第{at}{unit}与第{next}{unit}之间：分成{first}格和{second}格'],
    ['블록 사이의 점선을 선택하세요.', 'Select a dotted seam between cells.', 'マスの間の点線を選んでください。', '请选择格子之间的虚线。'],
    ['남은 컷 {count}회 · 확정할 때만 1회 사용해요.', 'Cuts left: {count} · Uses 1 only when confirmed.', '残り{count}回・確定時のみ1回消費。', '剩余{count}次 · 确认时才消耗1次。'],
    ['왼쪽', 'Left', '左', '左侧'],
    ['오른쪽', 'Right', '右', '右侧'],
    ['위', 'Top', '上', '上方'],
    ['아래', 'Bottom', '下', '下方'],
    ['{count}칸', '{count} cells', '{count}マス', '{count}格'],
    ['{parts} · 총 {total}칸', '{parts} · {total} cells total', '{parts}・合計{total}マス', '{parts} · 共{total}格'],
    ['이 위치로 자르면 가능한 수가 없어 게임이 끝나요.', 'This cut leaves no legal moves and will end the game.', 'ここで切ると置ける手がなくなり、ゲームが終わります。', '这样切割后将无路可走，游戏会结束。'],
    ['{parts} 블록으로 나뉩니다. 확정하면 컷 한 번을 사용합니다.', 'Splits into pieces of {parts}. Confirming uses one cut.', '{parts}のピースに分かれます。確定するとカットを1回使います。', '将分成{parts}的碎块。确认后消耗1次切割。'],
    ['두 조각으로 나눴어요! 각 조각을 따로 놓아보세요.', 'Two pieces! Place each one separately.', '2つに分かれました！それぞれ置いてみよう。', '已分成两块！分别放置吧。'],
    ['{pieces}조각으로 잘랐습니다. 남은 컷 {count}회.', 'Cut into {pieces} pieces. {count} cuts left.', '{pieces}ピースにカットしました。残り{count}回。', '已切成{pieces}块，剩余{count}次切割。'],
    ['이곳에는 놓을 수 없어요. 빈 공간을 찾아보세요.', 'That spot doesn’t fit. Find an empty space.', 'ここには置けません。空いている場所を探そう。', '这里放不下，找找其他空位吧。'],
    ['여기에는 놓을 수 없습니다. 다른 위치를 선택하세요.', 'Cannot place it here. Choose another position.', 'ここには置けません。別の場所を選んでください。', '无法放在这里，请选择其他位置。'],
    ['완벽해요! 보드를 전부 비워서 +300점', 'Perfect! All clear: +300 points', 'パーフェクト！全消しで+300点', '完美！清空棋盘+300分'],
    ['{lines}줄 클리어! 콤보 ×{combo}', '{lines} lines cleared! Combo ×{combo}', '{lines}ライン消去！コンボ×{combo}', '消除{lines}行列！连击×{combo}'],
    ['자르기 +{count}회', 'Cuts +{count}', 'カット+{count}回', '切割+{count}次'],
    ['{gained}점 획득. 현재 {score}점.', 'Earned {gained} points. Score: {score}.', '{gained}点獲得。現在{score}点。', '获得{gained}分，当前{score}分。'],
    ['{lines}줄 제거, 콤보 {combo}.', '{lines} lines cleared, combo {combo}.', '{lines}ライン消去、コンボ{combo}。', '消除{lines}行列，连击{combo}。'],
    ['남은 배치 {count}회.', 'Moves left: {count}.', '残り{count}手。', '剩余{count}步。'],
    ['챌린지 성공!', 'Challenge cleared!', 'チャレンジ成功！', '挑战成功！'],
    ['챌린지 종료.', 'Challenge ended.', 'チャレンジ終了。', '挑战结束。'],
    ['게임 종료.', 'Game over.', 'ゲーム終了。', '游戏结束。'],
    ['아래 블록을 먼저 선택해 주세요.', 'Select a block below first.', '先に下のブロックを選んでください。', '请先选择下方的方块。'],
    ['배치 가능', 'can place', '配置可能', '可放置'],
    ['배치 불가', 'cannot place', '配置不可', '无法放置'],
    ['새로운 최고 기록이에요!', 'A new best score!', 'ハイスコア更新！', '刷新最高分！'],
    ['최고 기록 {score}', 'Best score: {score}', 'ハイスコア {score}', '最高分 {score}'],
    ['클래식 모드입니다. 블록을 선택하세요.', 'Classic mode. Select a block.', 'クラシックモードです。ブロックを選んでください。', '经典模式，请选择方块。'],
    ['{count} / {total} 클리어', '{count} / {total} cleared', '{count} / {total} クリア', '已通关 {count} / {total}'],
    ['{count} / {total} 챕터', 'Chapter {count} / {total}', 'チャプター {count} / {total}', '第 {count} / {total} 章'],
    ['별 {count}개', '{count} stars', '星{count}個', '{count}颗星'],
    ['제한 {moves}수 · 컷 {cuts} · ★★★ {par}수', '{moves} moves · Cuts {cuts} · ★★★ {par}', '上限{moves}手・カット{cuts}回・★★★{par}手', '限{moves}步 · 切割{cuts}次 · ★★★{par}步'],
    ['이전 스테이지를 클리어하세요', 'Clear the previous stage', '前のステージをクリアしよう', '请先通过上一关'],
    ['이어하기 →', 'Continue →', '続きから →', '继续 →'],
    ['다시 도전 →', 'Retry →', '再挑戦 →', '重试 →'],
    ['도전하기 →', 'Play →', '挑戦する →', '挑战 →'],
    ['{difficulty} 완주!', '{difficulty} complete!', '{difficulty}をクリア！', '{difficulty}通关！'],
    ['챕터 클리어!', 'Chapter clear!', 'チャプタークリア！', '章节通关！'],
    ['한 번 더 도전해 볼까요?', 'Ready for another try?', 'もう一度挑戦しよう！', '再挑战一次吧？'],
    ['별 {count}개 획득', '{count} stars earned', '星{count}個獲得', '获得{count}颗星'],
    ['{count}개의 도전을 모두 완성했어요. 모든 스테이지에서 별 3개에 도전해 보세요.', 'You cleared all {count} challenges! Aim for 3 stars on every stage.', '全{count}ステージをクリア！すべてのステージで星3個を目指そう。', '全部{count}个挑战已完成！试着每关都拿到3颗星吧。'],
    ['{title} 완료! 다음 챕터가 열렸어요.', '{title} complete! The next chapter is unlocked.', '{title}クリア！次のチャプターが解放されました。', '{title}已完成！下一章已解锁。'],
    ['{title} 성공! 다음 스테이지가 열렸어요.', '{title} cleared! The next stage is unlocked.', '{title}クリア！次のステージが解放されました。', '{title}通关！下一关已解锁。'],
    ['배치 횟수를 모두 사용했어요. 같은 보드와 블록으로 다시 도전할 수 있어요.', 'You’re out of moves. Retry with the same board and blocks.', '手数を使い切りました。同じボードとブロックで再挑戦できます。', '步数已用完，可以用同样的棋盘和方块重新挑战。'],
    ['남은 컷으로도 놓을 수 있는 조각이 없어요. 배치 순서를 바꿔보세요.', 'Even your remaining cuts cannot make a piece fit. Try a different placement order.', '残りのカットを使っても置けるピースがありません。置く順番を変えてみよう。', '即使用剩余切割次数也无法得到可放置的碎块，试着改变放置顺序。'],
    ['{used} / {total}회', '{used} / {total} moves', '{used} / {total}手', '{used} / {total}步'],
    ['★★★ {three}회 이내 · ★★ {two}회 이내 · 컷은 배치 횟수에서 제외', '★★★ Within {three} moves · ★★ Within {two} · Cuts don’t use moves', '★★★ {three}手以内・★★ {two}手以内・カットは手数に含みません', '★★★ {three}步以内 · ★★ {two}步以内 · 切割不计步数'],
    ['다음 챕터로 →', 'Next chapter →', '次のチャプターへ →', '下一章 →'],
    ['다음 스테이지 →', 'Next stage →', '次のステージへ →', '下一关 →'],
    ['{title} 클리어. 별 {count}개 획득.', '{title} cleared. {count} stars earned.', '{title}クリア。星{count}個獲得。', '{title}通关，获得{count}颗星。'],
    ['{score}점', '{score} pts', '{score}点', '{score}分'],
    ['진행 중 · {score}점', 'In progress · {score} pts', 'プレイ中・{score}点', '进行中 · {score}分'],
    ['기본 컷 {count}회', 'Start with {count} cuts', 'カット{count}回でスタート', '初始{count}次切割'],
    ['결과 보기', 'Results', '結果を見る', '查看结果'],
    ['계속하기', 'Continue', '続ける', '继续'],
    ['이어하기', 'Continue', '続きから', '继续'],
    ['{count}개 스테이지', '{count} stages', '全{count}ステージ', '{count}个关卡'],
    ['★ {stars} / {total} · {chapters}개 챕터', '★ {stars} / {total} · {chapters} chapters', '★ {stars} / {total}・全{chapters}チャプター', '★ {stars} / {total} · {chapters}个章节'],
    ['클래식 또는 챌린지 모드를 선택하세요. 진행 중인 플레이는 각각 저장되어 있어요.', 'Choose Classic or Challenge. Progress is saved separately for each mode.', 'クラシックかチャレンジを選んでください。進行状況はそれぞれ保存されています。', '请选择经典或挑战模式，两种模式的进度分别保存。'],
    ['네온핏 타이틀 화면입니다. 게임 시작을 누르면 플레이 모드를 선택할 수 있어요.', 'NEON FIT title screen. Press Play to choose a game mode.', 'ネオンフィットのタイトル画面です。ゲームスタートでモードを選べます。', '霓虹拼图标题画面，点击开始游戏选择模式。'],
    ['같은 퍼즐에 다시 도전할까요?', 'Retry this puzzle?', '同じパズルに再挑戦しますか？', '重新挑战此谜题？'],
    ['현재 도전은 초기화되고, 획득한 별과 클리어 기록은 그대로 남아요.', 'This attempt will reset. Your stars and completed stages will be kept.', '現在の挑戦はリセットされます。星とクリア記録は残ります。', '当前挑战将重置，已获得的星星和通关记录会保留。'],
    ['새 보드에서 자르기 3회로 시작해요. 첫 보상은 1,000점이고 최고 기록은 보관돼요.', 'Start with 3 cuts on a fresh board. The first reward is at 1,000 points. Your best score is saved.', '新しい盤面でカット3回から始めます。最初の報酬は1,000点で、ハイスコアは保存されます。', '从新棋盘和3次切割开始。首次奖励在1,000分时发放，最高分会保留。'],
  ];
  const dictionaries = Object.fromEntries(languages.map((language, index) => [language.code,
    Object.fromEntries(messages.map(row => [row[0], row[index]]))]));
  let language = 'ko', documentRef, storageRef;
  let staticText = [], staticAttributes = [];
  let formatter = new Intl.NumberFormat('ko-KR');
  function normalize(value) {
    const code = String(value || '').toLowerCase().replace(/_/g, '-');
    if (/^zh(?:-|$)/.test(code)) return 'zh-Hans';
    return languages.find(item => item.code === code.split('-')[0])?.code || null;
  }
  function resolveLanguage({ query, saved, preferred = [] } = {}) {
    return normalize(query) || normalize(saved) || preferred.map(normalize).find(Boolean) || 'ko';
  }
  function t(key, values = {}) {
    let message = dictionaries[language][key];
    if (message === undefined) {
      const numberedTitle = key.match(/^(.*) (\d{3})$/);
      const cutSubtitle = key.match(/^컷 (\d+)회로 길을 열고 보드를 비우세요\.$/);
      if (numberedTitle && dictionaries[language][numberedTitle[1]]) message = t(numberedTitle[1]) + ' ' + numberedTitle[2];
      else if (cutSubtitle) return t('컷 {count}회로 길을 열고 보드를 비우세요.', { count: cutSubtitle[1] });
      else message = key;
    }
    return message.replace(/\{(\w+)\}/g, (match, name) => Object.hasOwn(values, name) ? String(values[name]) : match);
  }
  function apply() {
    if (!documentRef) return;
    documentRef.documentElement.lang = language;
    staticText.forEach(({ node, source }) => { if (node.isConnected) node.nodeValue = source.replace(source.trim(), t(source.trim())); });
    staticAttributes.forEach(({ node, name, source }) => { if (node.isConnected) node.setAttribute(name, t(source)); });
    documentRef.querySelectorAll('[data-language-select]').forEach(select => { select.value = language; });
    const { logo, cutPath } = languages.find(item => item.code === language);
    documentRef.getElementById('title-cut-line')?.setAttribute('d', cutPath);
    documentRef.querySelectorAll('[data-localized-logo]').forEach(image => {
      // Do not show the previous language while a new bitmap is loading.
      image.classList.remove('logo-ready');
      image.onload = () => image.classList.add('logo-ready');
      if (image.getAttribute('src') !== logo) image.setAttribute('src', logo);
      if (image.complete && image.naturalWidth > 0) image.classList.add('logo-ready');
    });
    const originalGame = documentRef.querySelector('.score-rules a');
    if (originalGame) originalGame.href = 'https://play.google.com/store/apps/details?id=com.block.juggle&hl=' + (language === 'zh-Hans' ? 'zh_CN' : language);
  }
  function setLanguage(value, persist = true) {
    const next = normalize(value);
    if (!next) return false;
    language = next;
    formatter = new Intl.NumberFormat(languages.find(item => item.code === language).locale);
    if (persist) { try { storageRef?.setItem(STORAGE_KEY, language); } catch { /* Session choice still works without storage. */ } }
    apply();
    return true;
  }
  function init(doc, nav, loc, storage) {
    documentRef = doc; storageRef = storage;
    staticText = []; staticAttributes = [];
    const walker = doc.createTreeWalker(doc.documentElement, 4);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (/[가-힣]/.test(node.nodeValue) && !node.parentElement.closest('script, style, [data-language-select]')) staticText.push({ node, source: node.nodeValue });
    }
    doc.querySelectorAll('[aria-label], [title], [alt], meta[name="description"]').forEach(node => {
      ['aria-label', 'title', 'alt', 'content'].forEach(name => {
        const source = node.getAttribute(name);
        if (source && /[가-힣]/.test(source)) staticAttributes.push({ node, name, source });
      });
    });
    let saved = null;
    try { saved = storage?.getItem(STORAGE_KEY); } catch { /* Use device language. */ }
    const query = new URLSearchParams(loc?.search || '').get('lang');
    setLanguage(resolveLanguage({ query, saved, preferred: nav?.languages || [nav?.language] }), !!normalize(query));
  }
  return { languages, dictionaries, STORAGE_KEY, normalize, resolveLanguage, t, init, apply, setLanguage,
    number: value => formatter.format(value), get language() { return language; } };
});
