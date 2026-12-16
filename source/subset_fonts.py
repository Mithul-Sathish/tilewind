"""Shrink the Latin fonts embedded in build/fonts*.css: keep only the characters a game screen can show
(Basic Latin, Latin-1, common punctuation, arrows) and store every face as WOFF2. Kerning, ligatures, number
styles and hinting are all kept, so the text looks the same. The Chinese brush faces are already cut to the
characters the game uses and are left alone. Run from source/:  python3 subset_fonts.py   (needs fonttools, brotli)
To add characters, widen KEEP and run it on CSS made from the original files in vendor/."""
import re, base64, io, sys
from fontTools.ttLib import TTFont
from fontTools import subset
KEEP = set(range(0x20, 0x7F)) | set(range(0xA0, 0x100)) | set(range(0x2010, 0x2028)) | set(range(0x2030, 0x203B)) \
     | set(range(0x2190, 0x219A)) | {0x2212, 0x2215, 0x25C6, 0x2605, 0x2713}
LATIN = {'TWserif', 'TWdisplay', 'TWbody'}
def shrink(b):
    f = TTFont(io.BytesIO(b)); keep = KEEP & set(f.getBestCmap())
    o = subset.Options(); o.layout_features = ['*']; o.name_IDs = ['*']; o.name_languages = ['*']; o.notdef_outline = True
    o.hinting = True; o.flavor = 'woff2'; o.drop_tables = []
    s = subset.Subsetter(o); s.populate(unicodes=keep); s.subset(f)
    out = io.BytesIO(); f.flavor = 'woff2'; f.save(out); return out.getvalue()
for name in sys.argv[1:] or ['build/fonts.css', 'build/fonts2.css', 'build/fonts3.css']:
    css = open(name).read(); before = len(css)
    def face(m):
        body = m.group(0); fam = re.search(r"font-family:'([^']+)'", body).group(1)
        if fam not in LATIN: return body
        b64 = re.search(r"base64,([^)]+)\)", body).group(1); new = shrink(base64.b64decode(b64))
        body = body.replace(b64, base64.b64encode(new).decode()); body = re.sub(r"data:font/[a-z0-9]+;", "data:font/woff2;", body)
        body = re.sub(r"format\(['\"]?[a-z]+['\"]?\)", "format('woff2')", body)
        return body
    css = re.sub(r"@font-face\{[^}]*\}", face, css); open(name, 'w').write(css)
    print(name, before, '->', len(css))
