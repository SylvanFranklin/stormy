#!/usr/bin/env python3
"""Run the web export scripts that a change needs.

Usage:
  python3 scripts/refresh_web.py              # files changed since HEAD (staged, unstaged, untracked)
  python3 scripts/refresh_web.py --since REV  # files changed since REV as well
  python3 scripts/refresh_web.py FILE...      # treat these files as changed
  python3 scripts/refresh_web.py --only NAME  # run named exporters (repeatable)
  python3 scripts/refresh_web.py --all        # run every exporter
  python3 scripts/refresh_web.py --list       # show exporters and their inputs
Add --dry-run to print the plan without running it.

An exporter runs when a changed file is one of its Typst entrypoints, a file
those entrypoints import (transitively), a data file they name, or an art file
named in a data or Typst file they read.
"""
import argparse
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# name: (command, Typst entrypoints, extra inputs)
EXPORTERS = {
    'themes': (['python3', 'scripts/export_web_themes.py'], ['typst/outputs/theme.typ'], ['data/themes.csv']),
    'helen-year': (['python3', 'scripts/export_web_helen_year.py'], ['typst/outputs/helen-year.typ'], ['data/helen-year-deck.csv']),
    'hospitality': (['python3', 'scripts/export_web_hospitality.py'], ['typst/outputs/hospitality.typ'], ['data/hospitality.csv', 'scripts/export_hospitality_data.py']),
    'experts': (['python3', 'scripts/export_web_experts.py'], ['typst/outputs/experts-web.typ'], ['data/experts.csv']),
    'gifts': (['bash', 'scripts/export_web_gifts.bash'], ['typst/outputs/gift-web.typ', 'typst/outputs/gift.typ'], ['data/gifts.csv', 'data/gift-pairs.csv']),
    'tokens': (['bash', 'scripts/export_web_tokens.bash'], ['typst/outputs/tokens.typ'], []),
    'damage-tokens': (['bash', 'scripts/export_web_storm_tokens.bash'], ['typst/outputs/damage-tokens.typ'], ['data/damage-tokens.csv']),
    'helens': (['bash', 'scripts/export_web_helens.bash'], ['typst/outputs/helen-backs-web.typ', 'typst/outputs/helen-web.typ'], ['data/helens-princesses.csv']),
    'ship-sheets': (['bash', 'scripts/export_ship_sheets.bash'], ['typst/outputs/ship.typ'], []),
    'colors': (['python3', 'scripts/export_web_colors.py'], ['typst/outputs/web-colors.typ'], []),
    'combat-dice': (['bash', 'scripts/export_web_combat_dice.bash'], ['typst/outputs/combat-dice.typ'], ['data/combat-dice.csv']),
    'heroes': (['python3', 'scripts/export_web_heroes.py'], [], ['data/heros.csv', 'typst/lib/heroes.typ']),
    'delay': (['bash', 'scripts/export_web_delay.bash'], ['typst/outputs/delay.typ', 'typst/lib/delay-card.typ'], []),
    'sequence': (['bash', 'scripts/export_web_sequence.bash'], ['typst/outputs/sequence-of-play.typ'], []),
    'tray-images': (['bash', 'scripts/export_web_tray_images.bash'], ['typst/outputs/sequence-of-play.typ', 'typst/outputs/theme.typ', 'typst/outputs/hospitality.typ', 'typst/outputs/helen-year.typ'], [str(path.relative_to(ROOT)) for path in (ROOT / 'web/public/cards').glob('*/back*.webp')] + ['web/public/cards/sequence-of-play.webp']),
}

QUOTED = re.compile(r'"([^"\n]+\.(?:typ|csv|json))"')
ART_DIRS = ('art/', 'art-low-res/', 'typst/assets/')


def resolve(source: Path, ref: str) -> Path:
    return (ROOT / ref.lstrip('/')) if ref.startswith('/') else (source.parent / ref)


def inputs(entrypoints):
    """Every file the entrypoints reach through quoted .typ/.csv/.json paths."""
    seen, stack = set(), [ROOT / p for p in entrypoints]
    while stack:
        path = stack.pop().resolve()
        if path in seen or not path.exists():
            continue
        seen.add(path)
        if path.suffix == '.typ':
            for ref in QUOTED.findall(path.read_text(encoding='utf-8')):
                stack.append(resolve(path, ref))
    return {p.relative_to(ROOT).as_posix() for p in seen if p.is_relative_to(ROOT)}


def changed_files(since):
    def git(*args):
        return subprocess.run(['git', *args], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split('\n')
    files = git('diff', '--name-only', 'HEAD') + git('ls-files', '--others', '--exclude-standard')
    if since:
        files += git('diff', '--name-only', since, 'HEAD')
    return {f for f in files if f}


def needed(changed, deps):
    hits = changed & deps
    art = [f for f in changed if f.startswith(ART_DIRS)]
    if art:
        for source in (d for d in deps if d.endswith(('.csv', '.typ')) and (ROOT / d).exists()):
            text = (ROOT / source).read_text(encoding='utf-8', errors='ignore')
            hits |= {f for f in art if Path(f).stem in text}
    return hits


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('files', nargs='*')
    parser.add_argument('--since')
    parser.add_argument('--only', action='append', choices=EXPORTERS)
    parser.add_argument('--all', action='store_true')
    parser.add_argument('--list', action='store_true')
    parser.add_argument('--dry-run', action='store_true')
    args = parser.parse_args()

    deps = {name: inputs(entry) | set(extra) | {cmd[-1]} for name, (cmd, entry, extra) in EXPORTERS.items()}
    if args.list:
        for name, files in deps.items():
            print(f'{name}: {" ".join(sorted(files))}')
        return 0

    if args.all or args.only:
        plan = {name: ['requested'] for name in (EXPORTERS if args.all else args.only)}
    else:
        changed = {Path(f).resolve().relative_to(ROOT).as_posix() if Path(f).exists() else f for f in args.files} or changed_files(args.since)
        plan = {name: sorted(hits) for name in EXPORTERS if (hits := needed(changed, deps[name]))}
        if not plan:
            print('No web exports needed for:', ' '.join(sorted(changed)) or '(no changes)')
            return 0

    failed = []
    for name, reasons in plan.items():
        cmd = EXPORTERS[name][0]
        print(f'== {name}: {" ".join(cmd)}  ({", ".join(reasons[:4])}{" …" if len(reasons) > 4 else ""})', flush=True)
        if not args.dry_run and subprocess.run(cmd, cwd=ROOT).returncode:
            failed.append(name)
    if failed:
        print('Failed:', ' '.join(failed), file=sys.stderr)
        return 1
    if not args.dry_run and any(n in plan for n in ('themes', 'hospitality', 'helen-year')):
        print('Note: web/cards.json changed. If card order or counts changed, update migrations in web/server.ts and web/src/card-migration.ts.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
