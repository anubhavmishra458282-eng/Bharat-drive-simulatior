#!/usr/bin/env bash
cd ~/BharatDriveSimulator/Bharat-drive-simulatior || exit 1
if [ -n "$(git status --porcelain)" ]; then
  git add -A
  git commit -m "auto-update: $(date '+%Y-%m-%d %H:%M:%S')"
  git push origin main
  echo "✅ Pushed to GitHub at $(date '+%H:%M:%S')"
else
  echo "⏳ No changes to push."
fi
