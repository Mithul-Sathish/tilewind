import re,sys,json,os,base64
CMG = os.environ.get('TW_CMG') == '1'          # the Coolmath Games build: no friends/online, no share card, no URLs, the site's hooks
CMG_DEBUG = os.environ.get('TW_CMG_DEBUG') == '1'  # test only: the Coolmath build with the test hooks left in
old=open('v2.html').read()
def cut(a,b,src=old):
    i=src.index(a); j=src.index(b,i); return src[i:j]
def rep(s,a,b,n=1):
    assert s.count(a)>=1, a[:60]; return s.replace(a,b) if n==0 else s.replace(a,b,n)
SEC='/* =========================================================\n   '
names=cut("const HAN_NUM","const C = {")
# the rules engine, untouched: hand analysis, dealing helpers, opponents, claims, scoring
core=cut(SEC+"HAND ANALYSIS",SEC+"MAIN LOOP")
for f in ['speed','sleep','shuffle','newMatch','setupHand']:
    core=rep(core,"function "+f+"(","function "+f+"_v2(")
core=core.replace("Math.random()","rnd()")           # seeded, so a saved hand replays exactly
core=rep(core,"diff = settings.difficulty","diff = (p.diff != null ? p.diff : S.diff)",0)  # a seat can have its own level (mixed tables, and the level test)  # opponents are fixed for a match
assert 'settings.difficulty' not in core.replace('settings.difficulty >= 1','')
core=core.replace("settings.difficulty >= 1","S.diff >= 1")
ICONS={
 'calendar':'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M4 10h16"/><path class="f" d="M12 11l1.4 2.6 2.9.4-2 2 .4 3-2.7-1.4L9.3 19l.4-3-2-2 2.9-.4z"/>',
 'album':'<path d="M6 3h13v14H6a2 2 0 0 0 0 4h13v-4M4 19V5q0-2 2-2M8 3v14m5.5-10 2.3 3-2.3 3-2.3-3z"/>',
 'trophy':'<path d="M6 3h12v6a6 6 0 0 1-12 0zM6 5H2c0 6 3 7 5 7m11-7h4c0 6-3 7-5 7m-5 3v5m-4 1h8"/>',
 'menu':'<path d="M4.5 7h15M4.5 12h15M4.5 17h15"/>',
 'gear':'<path d="M4 8h9M18 8h2M4 16h2M11 16h9"/><circle cx="15.5" cy="8" r="2.4"/><circle cx="8.5" cy="16" r="2.4"/>',
 'help':'<path d="M9 9.2a3.1 3.1 0 1 1 4.4 2.8c-1 .5-1.4 1.2-1.4 2.3"/><circle class="f" cx="12" cy="17.8" r="1.4"/>',
 'friends':'<circle cx="9" cy="8.5" r="3.2"/><circle cx="16.8" cy="9.8" r="2.5"/><path d="M3.2 19.5c.9-3.3 3.1-5 5.8-5s4.9 1.7 5.8 5"/><path d="M15.3 14.6c2.7-.4 4.8 1 5.6 4.2"/>',
 'music':'<path d="M9.5 17.5V6.2l9.5-2v11"/><circle class="f" cx="7.3" cy="17.6" r="2.6"/><circle class="f" cx="16.8" cy="15.4" r="2.6"/>',
 'sound':'<path class="f" d="M3.5 9.3h3.8L12 5.5v13l-4.7-3.8H3.5z"/><path d="M15.4 9a4.3 4.3 0 0 1 0 6"/><path d="M18 6.4a8 8 0 0 1 0 11.2"/>',
 'slash':'<path d="M4 4l16 16" stroke-width="2.8"/>',
 'bulb':'<path d="M9.2 18h5.6M10.2 21h3.6"/><path d="M12 3.2a5.8 5.8 0 0 0-3.4 10.5c.6.5 1 1.2 1 2V16h4.8v-.3c0-.8.4-1.5 1-2A5.8 5.8 0 0 0 12 3.2z"/>',
 'sort':'<path d="M7.5 4.5v15M4.5 16.5l3 3 3-3M16.5 19.5v-15M13.5 7.5l3-3 3 3"/>',
 'play':'<path class="f" d="M7.5 4.8v14.4L19.4 12z"/>',
 'close':'<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
 'back':'<path d="M10.5 6l-6 6 6 6M4.8 12h14.7"/>',
 'chat':'<path d="M4.5 5.5h15v10h-9l-4.5 3.8v-3.8H4.5z"/>',
 'wall':'<rect class="f" x="3" y="9" width="5" height="7" rx="1"/><rect class="f" x="9.5" y="9" width="5" height="7" rx="1"/><rect class="f" x="16" y="9" width="5" height="7" rx="1"/>',
 'globe':'<circle cx="12" cy="12" r="8.6"/><path d="M3.6 12h16.8M12 3.4c2.4 2.4 3.6 5.3 3.6 8.6s-1.2 6.2-3.6 8.6c-2.4-2.4-3.6-5.3-3.6-8.6s1.2-6.2 3.6-8.6z"/>',
 'eye':'<path d="M2.8 12s3.4-6 9.2-6 9.2 6 9.2 6-3.4 6-9.2 6-9.2-6-9.2-6z"/><circle cx="12" cy="12" r="2.6"/>',
}
icon=lambda n: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">'+ICONS[n]+'</svg>'
src=lambda f: open('src/'+f).read()
ROOM_LINES = "  const room = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);\n  renderHome(); showScreen('home'); setTimeout(tilesInBackground, 600);\n  if (!room && NET.onlineSaved()) setTimeout(() => rejoinOnline(NET.onlineSaved()), 700);\n  if (room) setTimeout(() => { if (NET.store.name && NET.store.room === room){ NET.join(room, NET.store.name).catch(e => { lobbyMsg = e.message; openFriends(room); }); } else openFriends(room); }, 700);\n"
READY_LINE = "  window.TW_ready = true; performance.mark('tw-ready');\n"
DEBUG_GLOBALS = 'window.TW_state = () => S;\nwindow.TW_themes = THEMES;\nwindow.TW_test = { analyzeDiscards, pickDiscardTile, humanClaim, claimOptions, chowTap, handOrder, groupSort, callCost, unseenFor };\nwindow.TW_net = NET;\nwindow.TW_api = { startLesson, firstQuestion, handOrder, onReorder, sortOnce, groupSort, callCost, setAutoSort, onTableView, onHold, PACE, setKind, weeklyNow, shareCard, rareReveal, COLLECTION, startGame, playOrResume, goHome, openBook, profile, settings, save, endWin, render, paintWin, callStroke, V };\nwindow.TW_autotest = (matches = 3) => new Promise(async res => {\n  autotest = true; let errors = 0;\n  for (let m = 0; m < matches; m++){\n    newMatch(); S.players[0].isHuman = false;\n    try { await runMatch(); } catch(e){ errors++; console.error(e); }\n  }\n  autotest = false; goHome(); res({ errors });\n});\n'
js = "(() => {\n'use strict';\nif (!window.THREE){ document.getElementById('bootMsg').textContent = 'The game could not load. Try reloading the page.'; return; }\n"
# Reuse the embedded face fonts in the SVG atlas.
js += "const FONT_CSS = document.getElementById('tw-face-fonts').textContent;\n"
js += "const ICON = " + json.dumps({k: icon(k) for k in ICONS}) + ";\n"
# Only the normal build can create a lobby, a network connection or a saved identity.
network = (src('net.js') + src('netui.js') + src('online.js')) if not CMG else '''
const NET = { active: () => false, live: () => false, onlineURL: () => '', store: {} };
const friendsMenu = () => '';
function bindFriendsMenu(){}
'''
js += names + src('meta.js') + src('faces.js') + src('sound.js') + core + src('view3d.js') + src('flow.js') + src('app.js') + src('planner.js') + src('challenge.js') + src('advanced.js') + src('more.js') + src('goals.js') + src('lesson.js') + network + src('rules.js') + src('skin.js') + src('credits.js') + (src('cmg.js') if CMG else '')
js += """
/* ---------------- boot ---------------- */
(async () => {
  performance.mark('tw-boot');
  const good = await V.init($('#stage'));
  performance.mark('tw-gl');
  if (!good){ $('#bootMsg').textContent = 'This device cannot show the 3D table. Try another browser, or turn on hardware acceleration in its settings.'; return; }
  applyCos(); V.applyTheme(themeOf(profile.theme)); V.warmUp();
  const seasonLine = seasonTick();
  V.setHelpers(settings.helpers);
  const room = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  renderHome(); showScreen('home'); setTimeout(tilesInBackground, 600);
  if (!room && NET.onlineSaved()) setTimeout(() => rejoinOnline(NET.onlineSaved()), 700);
  if (room) setTimeout(() => { if (NET.store.name && NET.store.room === room){ NET.join(room, NET.store.name).catch(e => { lobbyMsg = e.message; openFriends(room); }); } else openFriends(room); }, 700);
  TWprog(100);
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const bt = $('#boot'); bt.classList.add('gone'); setTimeout(() => bt.remove(), 350);
  window.TW_ready = true; performance.mark('tw-ready');
  if (seasonLine) setTimeout(() => toast('A new season', seasonLine), 900);
})();
window.TW_state = () => S;
window.TW_themes = THEMES;
window.TW_test = { analyzeDiscards, pickDiscardTile, humanClaim, claimOptions, chowTap, handOrder, groupSort, callCost, unseenFor };
window.TW_net = NET;
window.TW_api = { startLesson, firstQuestion, handOrder, onReorder, sortOnce, groupSort, callCost, setAutoSort, onTableView, onHold, PACE, setKind, weeklyNow, shareCard, rareReveal, COLLECTION, startGame, playOrResume, goHome, openBook, profile, settings, save, endWin, render, paintWin, callStroke, V };
window.TW_autotest = (matches = 3) => new Promise(async res => {
  autotest = true; let errors = 0;
  for (let m = 0; m < matches; m++){
    newMatch(); S.players[0].isHuman = false;
    try { await runMatch(); } catch(e){ errors++; console.error(e); }
  }
  autotest = false; goHome(); res({ errors });
});
})();
"""
js=js.replace('/*@ONLINE@*/', os.environ.get('TW_ONLINE','') if not CMG else '')
if CMG:
    # no table with friends and no online play: their entry points, the invite link on boot and the rejoin are gone
    js=rep(js, ROOM_LINES, "  renderHome(); showScreen('home'); setTimeout(tilesInBackground, 600);\n")
    js=rep(js, READY_LINE, READY_LINE + "  CMG.event('start');\n")
    if not CMG_DEBUG:
        # Production alone. Keep the four shared renderer values inside the game closure.
        js=rep(js, DEBUG_GLOBALS, '')
        js=rep(js, "'use strict';\n", "'use strict';\nconst viewState = Object.create(null);\n")
        js=re.sub(r'\bwindow\.TW_(chars|atlas|auto|gpu)\b', r'viewState.\1', js)
        # Test inputs always use their absent values, even if the host defines them.
        js=re.sub(r'\bwindow\.TW_(?:fast|holdMs|coached|kind|feed|shy|v8ai)\b', 'undefined', js)
        # Whole-line debug exports, test logs and the optional frame-time display.
        js=re.sub(r'(?m)^[ \t]*window\.TW_(?:net|lesson|V|dragdbg) = .+;$', '', js)
        js=re.sub(r'(?m)^[ \t]*if \(.*?window\.TW_(?:bad|fights|sndLog)\b.*$', '', js)
        # The first log is followed by an else branch for normal match results.
        js=re.sub(r'(?m)^([ \t]*if \(autotest\)) \(window\.TW_log = .*;$', r'\1 {}', js)
        js=rep(js, cut('const FPS_ON = ', '/* ---------------- screens', js),
               'function fpsStart(){}\nfunction fpsStop(){}\n')
        # Only drop the instrumentation in a chained assignment or inline statement.
        js=rep(js, 'window.TW_busy = false;', 'false;')
        js=rep(js, 'else window.TW_prewarm = Math.round(cost);', '')
        js=re.sub(r'\bwindow\.TW_(?:ready|busy|fps30|px|quality|room|tableScale|aa) = !?\w+;', '', js)
        js=rep(js, 'if (window.TWprog) TWprog(p);', 'TWprog(p);')
        assert not re.search(r'\bwindow\.TW', js), 'Unclassified Tilewind global in Coolmath production'
    js=js.replace('location.search', "''")                              # no address options at all (room, online, test switches)
    js=rep(js, "      ${window.Peer ? '<p><b>PeerJS</b> connects you to friends at the same table. MIT License.</p>' : ''}\n", '')  # not in this build
    assert not any(word in js for word in ('github.io', 'peerjs.com', 'WebSocket', 'tilewind.net', 'hFriends', 'hOnline'))
# The tile SVG embeds the contents of tw-face-fonts. Keep italic type in
# the page, but don't send it through the image decoder with all 42 tiles.
fonts = open('build/fonts.css').read()
italic_rule = re.compile(r'@font-face\{[^}]*font-style:italic[^}]*\}')
italic = ''.join(italic_rule.findall(fonts))
shell = src('shell.html').replace('/*@FONTS@*/', italic_rule.sub('', fonts))
shell = shell.replace('/*@FONTS2@*/', italic + open('build/fonts2.css').read())
shell = shell.replace('/*@FONTS3@*/', open('build/fonts3.css').read()).replace('/*@SKIN@*/',src('skin.css'))
# Only the populated title screen draws the embedded harbour illustration.
harbour = base64.b64encode(src('harbour.svg').encode()).decode('ascii')
shell=rep(shell, '/*@HOME@*/', src('home.css').replace('@HARBOUR@',harbour))
shell=re.sub(r'\{\{ic:(\w+)\}\}',lambda m: icon(m.group(1)),shell)
three=open('vendor/three.min.js').read()
# The pinned UMD wrapper starts with a deprecation notice joined by a comma
# to the factory call. Keep that call an expression and retain the MIT header.
if three.startswith('console.warn(\'Scripts "build/three.js"') and three.partition('\n')[0].endswith('),'):
    three='!'+three.partition('\n')[2]
assert '</script' not in three
peer=open('vendor/peerjs.min.js').read()
assert '</script' not in peer
# the game's own code, minified (about half the size, and quicker to read in). TW_MIN=0 leaves it readable for debugging
if os.environ.get('TW_MIN', '1') != '0':
    import subprocess, shutil
    esb = shutil.which('esbuild') or next((p for p in ['/opt/npm-tools/node_modules/.bin/esbuild', 'node_modules/.bin/esbuild'] if os.path.exists(p)), None)
    if esb:
        r = subprocess.run([esb, '--minify', '--charset=utf8', '--target=esnext', '--loader=js', '--log-level=warning'], input=js.encode(), capture_output=True)
        if r.returncode == 0: js = r.stdout.decode()
        else: print('esbuild failed, game code left unminified:', r.stderr.decode()[:400])
    else: print('esbuild not found: game code left unminified')
    assert '</script' not in js.lower()
# Ship the recording in the same file, outside the JavaScript parser.
track = '<script id="tw-track" type="audio/mpeg">' + base64.b64encode(open('audio/variation-1.mp3','rb').read()).decode('ascii') + '</script>'
if CMG:
    # Coolmath: no PeerJS (no outside servers, no browser-to-browser links), no Friends or Online buttons, no share card,
    # the title in a real head, and nothing written over the normal build
    shell=rep(shell, '<title>Tilewind Mahjong</title>\n<meta name="claude:viewport-fit-sides" content="cover">\n', '')
    if not CMG_DEBUG:
        # The boot scripts share a lexical binding, not a writable window property.
        shell=rep(shell, 'window.TWprog=', 'const TWprog=')
    shell=rep(shell, '/*@PORTAL@*/', '[data-share]{display:none!important}')
    out=shell+'<script>\n'+three+'\n</script>\n<script>TWprog(55)</script>\n<script>\n'+js+'</script>\n'+track
    assert 'github.io' not in out and 'peerjs.com' not in out and 'PeerJS' not in out
    open(os.environ.get('TW_OUT','build/coolmath.html'),'w').write('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tilewind Mahjong</title></head><body>'+out+'</body></html>')
    print(len(out)); sys.exit(0)
out=shell+'<script>\n'+three+'\n</script>\n<script>TWprog(45)</script>\n<script>\n/*! PeerJS 1.5.4, MIT License, https://github.com/peers/peerjs */\n'+peer+'\n</script>\n<script>TWprog(55)</script>\n<script>\n'+js+'</script>\n'+track
open('index.html','w').write(out)
open(__import__('os').environ.get('TW_OUT','build/test.html'),'w').write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"></head><body>'+out+'</body></html>')
print(len(out))
