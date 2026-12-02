const DEMO_BUNDLES = {
  'winter-deck': {
    name: '冬旅手帖（雪地牌組風格範例）',
    html: `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>冬旅手帖（雪地牌組風格範例）</title>
  <style>
    :root { --bg: #f4f5ef; --card: #fffef9; --ink: #28483f; --muted: #65736a; --accent: #a54e40; --line: #dce1d6; }
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; padding: 20px 16px 32px; background: var(--bg); color: var(--ink); font-family: system-ui, "Noto Sans TC", sans-serif; display: grid; place-items: center; }
    .wrap { width: min(100%, 440px); display: grid; gap: 14px; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; background: #eaf0e8; color: var(--ink); font-size: 12px; font-weight: 600; }
    h1 { margin: 6px 0 0; font-family: "Noto Serif TC", serif; font-size: 26px; }
    .card { padding: 18px; border: 1px solid #8da798; border-radius: 16px; background: var(--card); box-shadow: 0 14px 30px rgba(37, 65, 55, 0.12); display: grid; gap: 10px; }
    .card-top { display: flex; justify-content: space-between; font-size: 13px; color: var(--muted); }
    .card-top strong { color: var(--accent); }
    .art { height: 130px; border-radius: 10px; background: linear-gradient(180deg, #dce8e3, #f1f3ec); display: grid; place-items: center; font-size: 42px; }
    .title { font-family: "Noto Serif TC", serif; font-size: 22px; font-weight: 700; }
    .events { display: grid; gap: 8px; padding-top: 8px; border-top: 1px solid var(--line); font-size: 14px; }
    .row { display: grid; grid-template-columns: 52px 1fr; gap: 10px; }
    .time { color: var(--accent); font-weight: 600; font-variant-numeric: tabular-nums; }
    .picker { display: flex; gap: 6px; }
    .picker button { flex: 1; min-height: 44px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); color: var(--ink); font: inherit; font-weight: 600; cursor: pointer; }
    .picker button[aria-pressed="true"] { border-color: #b77868; background: #f6ebe4; color: var(--accent); }
  </style>
</head>
<body>
  <main class="wrap">
    <header>
      <span class="badge">風格範例 A · 霧白墨綠手帖</span>
      <h1>名古屋・白川鄉冬旅</h1>
    </header>
    <article class="card">
      <div class="card-top"><strong id="d-num">DAY 01</strong><span id="d-date">02/01 週日</span></div>
      <div class="art" id="d-art">❄</div>
      <div class="title" id="d-title">抵達名古屋</div>
      <div class="events" id="d-events"></div>
    </article>
    <nav class="picker" id="d-picker"></nav>
  </main>
  <script>
    google.script.run.withSuccessHandler(function (days) {
      var picker = document.getElementById('d-picker');
      function show(i) {
        var d = days[i];
        document.getElementById('d-num').textContent = 'DAY 0' + (i + 1);
        document.getElementById('d-date').textContent = d.date;
        document.getElementById('d-art').textContent = d.icon;
        document.getElementById('d-title').textContent = d.title;
        document.getElementById('d-events').innerHTML = d.events.map(function (ev) {
          return '<div class="row"><span class="time">' + ev[0] + '</span><span>' + ev[1] + '</span></div>';
        }).join('');
        Array.from(picker.children).forEach(function (btn, idx) {
          btn.setAttribute('aria-pressed', String(idx === i));
        });
      }
      picker.innerHTML = days.map(function (d, i) {
        return '<button type="button">' + d.short + '</button>';
      }).join('');
      Array.from(picker.children).forEach(function (btn, i) {
        btn.addEventListener('click', function () { show(i); });
      });
      show(0);
    }).getDemoDays('winter-deck');
  </script>
</body>
</html>`,
    rpcData: {
      getDemoDays: [
        { short: '2/1', date: '02/01 週日', icon: '❄', title: '抵達名古屋', events: [['09:00', 'TPE → NGO'], ['15:00', '名古屋城雪景'], ['19:00', 'Dormy Inn 榮']] },
        { short: '2/2', date: '02/02 週一', icon: '⛷', title: '鷲岳滑雪場', events: [['08:30', '滑雪巴士出發'], ['10:00', '全日滑雪體驗'], ['18:30', '飛驒高山溫泉']] },
        { short: '2/3', date: '02/03 週二', icon: '🏔', title: '白川鄉合掌村', events: [['09:10', '濃飛巴士前往白川鄉'], ['11:00', '城山展望台'], ['16:00', '返回名古屋']] },
      ],
    },
  },
  'sakura-editorial': {
    name: '京都春櫻誌（編輯雜誌風格範例）',
    html: `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>京都春櫻誌（編輯雜誌風格範例）</title>
  <style>
    :root { --paper: #fdf8f7; --ink: #2c2125; --rose: #c44b6c; --soft: #f7e4e9; --line: #ead5dc; }
    * { box-sizing: border-box; }
    body { margin: 0; background: var(--paper); color: var(--ink); font-family: "Noto Serif TC", "Songti TC", Georgia, serif; line-height: 1.7; }
    .hero { padding: 36px 20px 26px; background: linear-gradient(135deg, #fbe8ee, #fdf8f7); border-bottom: 1px solid var(--line); }
    .hero-inner { max-width: 680px; margin: 0 auto; }
    .eyebrow { color: var(--rose); font-family: system-ui, sans-serif; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; font-weight: 700; }
    h1 { margin: 8px 0 6px; font-size: clamp(28px, 6vw, 42px); font-weight: 700; }
    .sub { margin: 0; color: #6c565d; font-size: 15px; }
    .timeline { max-width: 680px; margin: 0 auto; padding: 24px 20px 48px; display: grid; gap: 22px; }
    .issue-day { padding: 20px; border-left: 3px solid var(--rose); background: #ffffff; border-radius: 0 12px 12px 0; box-shadow: 0 6px 20px rgba(196, 75, 108, 0.08); }
    .issue-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-bottom: 12px; padding-bottom: 8px; border-bottom: 1px dashed var(--line); }
    .issue-head h2 { margin: 0; font-size: 20px; }
    .issue-head span { font-family: system-ui, sans-serif; font-size: 12px; color: var(--rose); font-weight: 700; }
    .stop { display: flex; gap: 12px; padding: 6px 0; font-family: system-ui, sans-serif; font-size: 14px; }
    .stop strong { color: var(--rose); min-width: 48px; }
  </style>
</head>
<body>
  <header class="hero">
    <div class="hero-inner">
      <div class="eyebrow">風格範例 B · 雜誌排版（完全不同 HTML/CSS）</div>
      <h1>京都・鴨川春櫻散步手冊</h1>
      <p class="sub">此畫面由旅程本身提供完整 HTML 與樣式，APP 外殼不包含任何一行粉紅排版樣式。</p>
    </div>
  </header>
  <main class="timeline" id="timeline"></main>
  <script>
    google.script.run.withSuccessHandler(function (days) {
      document.getElementById('timeline').innerHTML = days.map(function (day) {
        return '<section class="issue-day"><div class="issue-head"><h2>' + day.title + '</h2><span>' + day.date + '</span></div>'
          + day.stops.map(function (s) {
              return '<div class="stop"><strong>' + s[0] + '</strong><span>' + s[1] + '</span></div>';
            }).join('')
          + '</section>';
      }).join('');
    }).getDemoDays('sakura-editorial');
  </script>
</body>
</html>`,
    rpcData: {
      getDemoDays: [
        { date: 'DAY 1 · 04/02', title: '哲學之道與南禪寺', stops: [['09:30', '蹴上傾斜鐵道賞櫻'], ['11:30', '南禪寺水路閣'], ['14:00', '哲學之道咖啡散步']] },
        { date: 'DAY 2 · 04/03', title: '嵐山渡月橋與祇園夜櫻', stops: [['08:30', '嵐山竹林小徑'], ['13:00', '天龍寺庭園'], ['19:00', '圓山公園垂枝櫻點燈']] },
      ],
    },
  },
};
