"""Build the fictional cottage furniture with procedural meshes and solid materials."""


def furniture(room, name, x, y):
    return empty(f'furniture_{room}_{name}', rooms[room], (x, y, 0), room=room, furniture=name)


def table(parent, width, depth, height):
    box('table_top', parent, (0, 0, height), (width, depth, .08), 'wood2', .03)
    for x in (-width / 2 + .12, width / 2 - .12):
        for y in (-depth / 2 + .12, depth / 2 - .12):
            box('table_leg', parent, (x, y, height / 2), (.09, .09, height), 'wood2', .012)


sofa = furniture('living', 'sofa', 1.65, 1.11)
box('sofa_base', sofa, (0, 0, .28), (1.82, .78, .35), 'olive3', .08)
box('sofa_back', sofa, (0, -.33, .63), (1.82, .20, .58), 'olive', .08)
for x in (-.81, .81):
    box('sofa_arm', sofa, (x, 0, .49), (.20, .76, .28), 'olive', .075)
for x in (-.38, .38):
    box('sofa_cushion', sofa, (x, .06, .47), (.71, .58, .12), 'olive2', .055)
table(furniture('living', 'coffee_table', 1.65, 2.15), 1.14, .51, .49)

dining = furniture('living', 'dining_table', 6.05, 1.80)
table(dining, 1.28, .82, .78)
for y, direction in ((-.82, -1), (.82, 1)):
    chair = empty('dining_chair', dining, (0, y, 0))
    table(chair, .47, .46, .45)
    box('chair_back', chair, (0, direction * .19, .68), (.44, .08, .55), 'wood2', .035)
    box('chair_cushion', chair, (0, 0, .50), (.40, .39, .07), 'blanket', .025)

bed = furniture('bedroom', 'bed', 1.51, 5.12)
box('bed_base', bed, (0, 0, .24), (1.46, 1.92, .35), 'wood', .035)
box('headboard', bed, (0, .91, .54), (1.46, .10, .96), 'wood2', .028)
box('mattress', bed, (0, 0, .49), (1.39, 1.82, .22), 'linen', .05)
box('quilt', bed, (0, -.32, .61), (1.42, 1.18, .10), 'blanket', .045)
for x in (-.33, .33):
    box('pillow', bed, (x, .65, .63), (.48, .33, .14), 'white', .045)

counter = furniture('kitchen', 'counter', 7.07, 4.82)
box('counter_body', counter, (0, 0, .45), (.55, 1.51, .90), 'wood', .024)
box('counter_top', counter, (0, 0, .94), (.65, 1.61, .10), 'trim', .025)
for y in (-.72, .03):
    hinge = interactive(f'kitchen_cupboard_{"left" if y < 0 else "right"}', counter,
                        (-.30, y, 0), 'kitchen', '橱柜门', -90)
    box('cupboard_door', hinge, (0, .35, .46), (.06, .69, .81), 'olive', .02)
    box('cupboard_handle', hinge, (-.05, .61, .50), (.04, .09, .035), 'black', .008)
for x in (-.11, .13):
    for y in (.22, .45):
        box('cooktop_plate', counter, (x, y, 1.0), (.17, .17, .026), 'black', .03)
box('sink', counter, (0, -.43, 1.0), (.43, .47, .05), 'metal', .04)
box('sink_faucet', counter, (.16, -.43, 1.12), (.04, .10, .22), 'metal', .014)

for room, x, y in (('living', 3.9, 1.7), ('bedroom', 1.7, 4.7), ('kitchen', 6.3, 5.0), ('entry', 4.45, 5.35)):
    FIXTURES.append({'room': room, 'position': [x, y, 2.44]})
    box('ceiling_light', rooms[room], (x, y, 2.55), (.28, .28, .13), 'bulb', .05)
