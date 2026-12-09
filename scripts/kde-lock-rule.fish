#!/usr/bin/env fish
# Opt-in KWin rule for Ragnar the Keyboard Smasher (plan §11.1, docs/linux-setup.md).
#
# What it does: adds ONE window rule to ~/.config/kwinrulesrc that makes KWin "ignore global
# shortcuts" while the app's window is focused. Without it, Super, Alt+Tab, Ctrl+Alt+T, Meta+L and
# similar KDE shortcuts still reach the desktop when a baby presses them (Phase 0 spike, docs/spikes.md).
#
# Side effect: while that window has focus, Alt+Tab, Meta and KRunner do not work FOR THAT WINDOW.
# Nothing else changes. Undo it any time with --remove.
#
# Usage: kde-lock-rule.fish [--yes] [--dry-run] [--no-reload]
#        kde-lock-rule.fish --status | --remove [--yes] | --help

set -g RULE_ID 7e3d5a10-52c4-4b8e-9a61-5a9a0c0de001 # fixed, so re-running updates instead of duplicating
set -g WMCLASS ragnar-keyboard-smasher # window class verified with KWin's "Detect Window Properties"
set -g RULE_DESC "Ragnar the Keyboard Smasher: ignore global shortcuts"
set -g RC kwinrulesrc

set -g mode apply
set -g yes 0
set -g dry 0
set -g reload 1
for arg in $argv
    switch $arg
        case --remove --status
            set mode (string sub --start 3 -- $arg)
        case --yes -y
            set yes 1
        case --dry-run
            set dry 1
        case --no-reload
            set reload 0
        case -h --help
            sed -n '2,13p' (status filename) | string replace -r '^# ?' ''
            exit 0
        case '*'
            echo "Unknown option: $arg (try --help)" >&2
            exit 2
    end
end

for tool in kwriteconfig6 kreadconfig6
    if not command -q $tool
        echo "$tool not found. This script is for KDE Plasma 6 (pacman -S kconfig)." >&2
        exit 1
    end
end

function rule_ids
    kreadconfig6 --file $RC --group General --key Order | string split ','
end

function has_rule
    contains -- $RULE_ID (rule_ids)
end

function reload_kwin
    if test $reload -eq 0
        return
    end
    if command -q qdbus6; and qdbus6 org.kde.KWin /KWin reconfigure >/dev/null 2>&1
        echo "KWin reloaded."
    else
        echo "Could not reload KWin automatically. Log out and in, or run: qdbus6 org.kde.KWin /KWin reconfigure"
    end
end

function confirm
    if test $yes -eq 1
        return 0
    end
    read -l -P "$argv[1] [y/N] " answer
    string match -qri '^y(es)?$' -- $answer
end

switch $mode
    case status
        if has_rule
            echo "Installed: rule $RULE_ID (window class $WMCLASS, disableglobalshortcuts="(kreadconfig6 --file $RC --group $RULE_ID --key disableglobalshortcuts)")."
        else
            echo "Not installed."
        end

    case apply
        echo "This adds a KWin window rule for windows of class '$WMCLASS':"
        echo "  - KWin will ignore global shortcuts (Super, Alt+Tab, Meta+L, Ctrl+Alt+T, ...) while the app is focused."
        echo "  - Only that window is affected. Undo with: $(status filename) --remove"
        echo "File: "(test -n "$XDG_CONFIG_HOME"; and echo $XDG_CONFIG_HOME; or echo ~/.config)"/$RC"
        if test $dry -eq 1
            echo "[dry run] nothing written."
            exit 0
        end
        if not confirm "Add the rule?"
            echo "Cancelled. Nothing changed."
            exit 1
        end
        kwriteconfig6 --file $RC --group $RULE_ID --key Description $RULE_DESC
        kwriteconfig6 --file $RC --group $RULE_ID --key wmclass $WMCLASS
        kwriteconfig6 --file $RC --group $RULE_ID --key wmclassmatch 1 # exact match
        kwriteconfig6 --file $RC --group $RULE_ID --key disableglobalshortcuts true
        kwriteconfig6 --file $RC --group $RULE_ID --key disableglobalshortcutsrule 2 # 2 = Force
        if not has_rule
            set -l ids (rule_ids | string match -v '')
            kwriteconfig6 --file $RC --group General --key Order (string join , $ids $RULE_ID)
        end
        echo "Rule added."
        reload_kwin

    case remove
        set -l leftover (kreadconfig6 --file $RC --group $RULE_ID --key wmclass)
        if not has_rule; and test -z "$leftover"
            echo "Not installed. Nothing to remove."
            exit 0
        end
        if test $dry -eq 1
            echo "[dry run] would remove rule $RULE_ID."
            exit 0
        end
        if not confirm "Remove the rule?"
            echo "Cancelled. Nothing changed."
            exit 1
        end
        for key in Description wmclass wmclassmatch disableglobalshortcuts disableglobalshortcutsrule
            kwriteconfig6 --file $RC --group $RULE_ID --key $key --delete
        end
        set -l remaining (rule_ids | string match -v -e $RULE_ID | string match -v '')
        kwriteconfig6 --file $RC --group General --key Order (string join , $remaining)
        echo "Rule removed."
        reload_kwin
end
