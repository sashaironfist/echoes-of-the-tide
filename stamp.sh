#!/bin/sh
# Run before pushing: gives index.html's scripts and stylesheet a new ?v= stamp,
# so browsers never mix a new page with old cached code (GitHub Pages caches files for 10 min).
V=$(date +%Y%m%d%H%M)
sed -i -E "s#(src=\"js/[a-z]+\.js)(\?v=[0-9]+)?\"#\1?v=$V\"#g; s#(href=\"style\.css)(\?v=[0-9]+)?\"#\1?v=$V\"#" index.html
echo "Stamped assets with v=$V"
