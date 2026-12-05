"""The family (and the ice-cream vendor), mirroring FAMILY in src/game.js: shape, colours, outfit, hair."""
PEOPLE = {
    'mum':     dict(gender=0.0, years=40, muscle=0.5, weight=0.45, h=2.24, skin=0xf0c39a, hair=0x5a3420, style='ponytail', brows=0x4a2c1a, lips=0xc26a60, iris=0x6b4a2c,
                    top=dict(type='dress', col=0xe0654f, pat='dots', pat2=0xfff3e2, hem=0.62), shoes=dict(type='sandal', col=0xb07a48)),
    'dad':     dict(gender=1.0, years=42, muscle=0.58, weight=0.5, h=2.42, skin=0xe9b68b, hair=0x3a281a, style='short', brows=0x2e2016, lips=0xb06a5e, iris=0x4a6a7a,
                    top=dict(type='tee', col=0x2c4f7c), bottom=dict(type='shorts', col=0xf08a3c, pat='hibiscus', pat2=0xffe7b8), shoes=dict(type='slider', col=0x23262b)),
    'nana':    dict(gender=0.0, years=68, muscle=0.4, weight=0.62, h=2.08, skin=0xf2cead, hair=0xe8e5df, style='curly', brows=0xb3aca3, lips=0xc07a78, iris=0x5a7a8a, cheeks=True,
                    top=dict(type='dress', col=0x8f78c2, pat='floral', pat2=0xfbeaff, sleeves=True, hem=0.78), shoes=dict(type='flat', col=0xf1ece2)),
    'papa':    dict(gender=1.0, years=70, muscle=0.42, weight=0.68, h=2.2, skin=0xe6b289, hair=0xd4d1cc, style='bald', moustache=True, brows=0xb3aca3, lips=0xa86a5e, iris=0x5a6a5a,
                    top=dict(type='polo', col=0x9cc4de), bottom=dict(type='shorts', col=0xd6c197), shoes=dict(type='sandal', col=0x5e4128), socks=0xf7f7f2),
    'auntie':  dict(gender=0.0, years=33, muscle=0.52, weight=0.42, h=2.2, skin=0xd8a176, hair=0x1c1411, style='long', brows=0x1c1411, lips=0xb05a58, iris=0x3a2a1c,
                    top=dict(type='tank', col=0x17b3a6), bottom=dict(type='shorts', col=0xf7f2e8), shoes=dict(type='trainer', col=0xffffff)),
    'toddler': dict(gender=0.5, years=2.5, h=1.2, skin=0xf6d2b2, hair=0xc9a268, style='tuft', brows=0xb08a58, lips=0xd88880, iris=0x4a6a8a, cheeks=True,
                    top=dict(type='tee', col=0xffd23f, pat='stripes', pat2=0x2f7fbf), bottom=dict(type='shorts', col=0x2f6f9e), shoes=dict(type='bare')),
    'vendor':  dict(gender=1.0, years=30, muscle=0.55, weight=0.48, h=2.28, skin=0xd9a47c, hair=0x2a1d14, style='short', brows=0x2a1d14, lips=0xa8645a, iris=0x3a2a1c,
                    top=dict(type='tee', col=0xe05a4a, pat='stripes', pat2=0xfbf6ec), bottom=dict(type='shorts', col=0x2f3e5a), shoes=dict(type='trainer', col=0xffffff)),
}

# background people (plane passengers, Plaza tourists): npc=True ships only BodyMid/BodyLOD and light hair, 512 px texture
NPCS = {
    'npc_a': dict(npc=True, gender=0.0, years=31, muscle=0.5, weight=0.45, h=2.2, skin=0xe8b896, hair=0x2a1a12, style='long', brows=0x2a1a12, lips=0xb86a62, iris=0x4a3020,
                  top=dict(type='tee', col=0xf4f1ea), bottom=dict(type='trousers', col=0x3a5a8a), shoes=dict(type='trainer', col=0xffffff)),
    'npc_b': dict(npc=True, gender=1.0, years=55, muscle=0.5, weight=0.6, h=2.3, skin=0xe2ad86, hair=0x9a958e, style='short', brows=0x6a645c, lips=0xa8645a, iris=0x4a5a6a,
                  top=dict(type='polo', col=0x24345a), bottom=dict(type='trousers', col=0xc8b48e), shoes=dict(type='flat', col=0x4a3828)),
    'npc_c': dict(npc=True, gender=0.0, years=64, muscle=0.4, weight=0.6, h=2.08, skin=0xf0cbaa, hair=0xd8d2c8, style='curly', brows=0xa8a098, lips=0xc07a78, iris=0x5a7a8a,
                  top=dict(type='dress', col=0x3f6fa8, pat='floral', pat2=0xf4f0ff, sleeves=True, hem=0.75), shoes=dict(type='flat', col=0xe8e2d6)),
    'npc_d': dict(npc=True, gender=1.0, years=24, muscle=0.6, weight=0.42, h=2.36, skin=0x8a5a3c, hair=0x141010, style='short', brows=0x141010, lips=0x7a4a40, iris=0x2a1a10,
                  top=dict(type='tee', col=0x3a8a5a, pat='stripes', pat2=0xf2f0e8), bottom=dict(type='shorts', col=0xb8a47a), shoes=dict(type='trainer', col=0x2a2a2a)),
    'npc_e': dict(npc=True, gender=0.0, years=45, muscle=0.5, weight=0.5, h=2.18, skin=0xf2c9a4, hair=0xd9b26a, style='ponytail', brows=0x9a7a4a, lips=0xc46a64, iris=0x4a7a9a,
                  top=dict(type='tank', col=0xe8705a), bottom=dict(type='shorts', col=0xf2eee4), shoes=dict(type='sandal', col=0xa87a4a)),
    'npc_f': dict(npc=True, gender=1.0, years=38, muscle=0.55, weight=0.55, h=2.32, skin=0xc89070, hair=0x2a1e16, style='bald', brows=0x2a1e16, lips=0x9a5a50, iris=0x3a2a1a,
                  top=dict(type='tee', col=0x26282c), bottom=dict(type='trousers', col=0x6a6e74), shoes=dict(type='trainer', col=0xe8e4dc)),
    'npc_g': dict(npc=True, gender=0.0, years=23, muscle=0.5, weight=0.4, h=2.16, skin=0xd9a07a, hair=0x6a2a1a, style='long', brows=0x4a2014, lips=0xb85a5a, iris=0x3a5a3a,
                  top=dict(type='dress', col=0xe8c040, pat='dots', pat2=0xfff8e8, hem=0.6), shoes=dict(type='sandal', col=0x8a5a3a)),
    'npc_h': dict(npc=True, gender=1.0, years=72, muscle=0.42, weight=0.62, h=2.24, skin=0xeab890, hair=0xe0ddd6, style='bald', moustache=True, brows=0xc8c4bc, lips=0xa86a5e, iris=0x5a6a6a,
                  top=dict(type='polo', col=0xf4f2ee), bottom=dict(type='trousers', col=0x2a3a5a), shoes=dict(type='flat', col=0x3a2a20)),
}
PEOPLE.update(NPCS)
