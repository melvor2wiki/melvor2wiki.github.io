"""Exact changes disclosed in the official v0.11.8-alpha changelog.

This is deliberately not a replacement for the extracted 27079290 game package.
Relative, rounded probability changes and new recipes need the real source data.
"""
import math

# Enemy ID, unique item identifying the table, old activation, new activation.
LOOT_TABLES = (
    ('ToxicRazorfish', 'ToxicRazorsScimitar', 0.40, 0.55),
    ('ToxicMoth', 'ToxicPowderWand', 0.40, 0.55),
    ('CreeperVines', 'EnsnaringBoots', 0.50, 0.65),
    ('MangroveMantis', 'MantisDefender', 0.15, 0.20),
    ('MurkwoodSpinner', 'SpiderSilkVambraces', 0.50, 0.65),
    ('MurkwoodTrapper', 'SpiderSilkBoots', 0.50, 0.65),
    ('GreenSlime', 'AmuletOfMelee', 0.20, 0.25),
    ('RedSlime', 'AmuletOfRanged', 0.20, 0.25),
    ('BlueSlime', 'AmuletOfMagic', 0.20, 0.25),
)
UPGRADE_COSTS = (
    ('RainbowStaff', 'RainbowSlime', 2, 1),
    ('RoyalBeeRing', 'RoyalHoney', 4, 2),
)
SOURCE = 'https://news.melvoridle.com/game-update-v0-11-8-alpha/'


def apply_verified_patch(payload):
    if payload['build'] != '26886380':
        raise ValueError('The partial overlay requires the extracted v0.11.7 build.')
    objects = payload['game']['Objects']
    enemies = {row['Id']: row for row in objects['Enemy']}
    upgrades = {row['Id']: row for row in objects['ItemUpgrade']}
    applied = []
    changes = []
    for enemy, item, old, new in LOOT_TABLES:
        tables = [
            t for t in enemies[enemy]['Drops']['ItemTables']
            if any(row['Item'] == 'MelvorBase:' + item for row in t['Table'])
        ]
        if len(tables) != 1:
            raise ValueError(f'Unexpected loot table for {enemy}: {item}')
        table = tables[0]
        if not math.isclose(table['Chance'], old, abs_tol=1e-12):
            raise ValueError(f'Unexpected previous activation chance for {enemy}: {table["Chance"]}')
        changes.append((table, 'Chance', new))
        applied.append({'kind': 'loot', 'enemy': enemy, 'item': item, 'before': old, 'after': new})
    for upgrade, item, old, new in UPGRADE_COSTS:
        rows = [r for r in upgrades[upgrade]['Costs']['Items'] if r['Item'] == 'MelvorBase:' + item]
        if len(rows) != 1 or rows[0]['Quantity'] != old:
            raise ValueError(f'Unexpected previous upgrade cost for {upgrade}: {item}')
        changes.append((rows[0], 'Quantity', new))
        applied.append({'kind': 'upgrade', 'upgrade': upgrade, 'item': item, 'before': old, 'after': new})
    # Validate all records before changing any of them.
    for row, field, value in changes:
        row[field] = value
    payload['partialPatch'] = {
        'version': '0.11.8-alpha',
        'targetBuild': '27079290',
        'source': SOURCE,
        'applied': applied,
    }
    print(f'Applied {len(applied)} exact v0.11.8 balance changes; retaining v0.11.7 base-build metadata.')
