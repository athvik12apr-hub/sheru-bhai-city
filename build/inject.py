#!/usr/bin/env python3
"""Rebuild index.html from index.orig.html with look2.js injected at the end of the module."""
import shutil, os
src = '/workspace/sheru-site/index.html'
orig = '/workspace/sheru-site/index.orig.html'
if not os.path.exists(orig):
    shutil.copy(src, orig)
base = open(orig).read()
add = open('/workspace/look2.js').read() + '\n' + open('/workspace/look3.js').read() + '\n' + open('/workspace/look4.js').read() + '\n' + open('/workspace/look5.js').read() + '\n' + open('/workspace/look8.js').read() + '\n' + open('/workspace/look9.js').read()
base = base.replace('<script type="module">', '<script src="./cars/ken/data.js"></script>\n<script type="module">', 1)
i = base.rfind('</script>')
assert i > 0
body = base[:i] + '\n' + add + '\n' + base[i:]
body = body.replace(".setScalar(.42)", ".setScalar(.46)")
body = body.replace("D=+Q.get('d')||(8)", "D=+Q.get('d')||(7.4)").replace("Hh=+Q.get('h')||(4.5)", "Hh=+Q.get('h')||(4.1)")
open(src, 'w').write(body)
print('cam', "D=+Q.get('d')||(7.4)" in body)
print('ok', len(base), '->', len(base) + len(add))
