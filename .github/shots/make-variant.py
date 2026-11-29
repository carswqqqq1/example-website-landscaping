# Temporary: copy of a site dir with the Source Sans 3 400 fallback at a given size-adjust (300 keeps 93.67%).
import sys, shutil, re
src, dst, adj = sys.argv[1], sys.argv[2], float(sys.argv[3])
shutil.copytree(src, dst, ignore=shutil.ignore_patterns('.git'))
p = dst + '/fonts.min.css'; s = open(p).read()
old = re.search(r"@font-face\{font-family:'Source Sans 3 Fallback';font-style:normal;font-weight:300 400;[^}]*\}", s).group(0)
w300 = old.replace('font-weight:300 400', 'font-weight:300')
w400 = old.replace('font-weight:300 400', 'font-weight:400').replace('size-adjust:93.67%', f'size-adjust:{adj}%').replace('ascent-override:108.89%', f'ascent-override:{108.89*93.67/adj:.2f}%').replace('descent-override:42.7%', f'descent-override:{42.7*93.67/adj:.2f}%')
s = s.replace(old, w300 + w400); open(p, 'w').write(s); print(w400)
