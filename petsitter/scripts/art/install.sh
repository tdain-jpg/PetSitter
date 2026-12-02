#!/bin/sh
# Installs (or reinstalls) the blog art job on this Mac: blog_art.py every
# 30 minutes via launchd. It does nothing unless a draft is waiting for art,
# and skips the run if ComfyUI (com.timdain.comfyui) is not up.
#
#   sh petsitter/scripts/art/install.sh            install / update
#   sh petsitter/scripts/art/install.sh uninstall  remove
#
# Needs ~/.config/pawstructions/blog-art.env (BLOG_FN_URL, BLOG_ART_SECRET).
# Log: ~/Library/Logs/pawstructions-blog-art.log
set -eu
LABEL=com.pawstructions.blog-art
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
SCRIPT="$(cd "$(dirname "$0")" && pwd)/blog_art.py"
LOG="$HOME/Library/Logs/pawstructions-blog-art.log"

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
if [ "${1:-}" = "uninstall" ]; then
  rm -f "$PLIST"
  echo "removed $LABEL"
  exit 0
fi

[ -f "$HOME/.config/pawstructions/blog-art.env" ] || { echo "missing ~/.config/pawstructions/blog-art.env"; exit 1; }

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/usr/bin/python3</string><string>$SCRIPT</string></array>
  <key>StartInterval</key><integer>1800</integer>
  <key>RunAtLoad</key><true/>
  <key>LowPriorityIO</key><true/>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "installed $LABEL (every 30 minutes); log: $LOG"
