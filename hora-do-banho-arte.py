# Embute as imagens de hora-do-banho-arte/ no HTML como data URIs.
# Uso: python3 hora-do-banho-arte.py
import base64, os, re
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hora-do-banho-arte')
F = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hora-do-banho.html')
mime = {'.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png'}
art = {}
for n in sorted(os.listdir(D)):
    k, e = os.path.splitext(n)
    if e in mime:
        art[k] = 'data:%s;base64,%s' % (mime[e], base64.b64encode(open(os.path.join(D, n), 'rb').read()).decode())
js = '/*ART*/const ART = {' + ','.join('%s:"%s"' % kv for kv in art.items()) + '};/*ENDART*/'
s = open(F, encoding='utf8').read()
s2 = re.sub(r'/\*ART\*/.*?/\*ENDART\*/', lambda m: js, s, flags=re.S)
open(F, 'w', encoding='utf8').write(s2)
print('imagens:', list(art), 'html:', len(s2) // 1024, 'KB')
