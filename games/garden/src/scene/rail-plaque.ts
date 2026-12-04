import { CanvasTexture, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';

export type PlaqueMount = readonly [x: number, y: number, width: number, height: number, frontZ: number, backZ: number];

const FONT = 'Duet Garden Rail Signs';
let signFont: Promise<FontFace> | undefined;
export function drawRailLettering(ctx: CanvasRenderingContext2D, text: string, ink: string,
  size: number, x: number, y: number, width: number, redraw: () => void) {
  signFont ??= new FontFace(FONT, `url("${import.meta.env.BASE_URL}fonts/rail-signs.woff2")`).load().then(face => {
    document.fonts.add(face);
    return face;
  });
  const draw = (family: string) => {
    ctx.font = `${size}px ${family}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = ink;
    ctx.fillText(text, x, y, width);
    redraw();
  };
  // Keep the panel readable if the local font file cannot be loaded.
  void signFont.then(() => draw(`"${FONT}"`), () => draw('serif'));
}

/** Replace the painted inscription inside the model's existing frame, on both sides. */
export function railPlaqueMaterial(text: string, panel: string, ink: string, aspect: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(192 * aspect);
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = panel;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  drawRailLettering(ctx, text, ink, 148, canvas.width / 2, 96, canvas.width * .9, () => { texture.needsUpdate = true; });
  return new MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: 0xffffff, emissiveIntensity: .13, roughness: .8 });
}

export function railPlaque(material: MeshStandardMaterial, mount: PlaqueMount) {
  const [x, y, width, height, frontZ, backZ] = mount;
  const group = new Group();
  group.name = 'rail-plaque';
  for (const [z, yaw] of [[frontZ, 0], [backZ, Math.PI]]) {
    const face = new Mesh(new PlaneGeometry(width, height), material);
    face.position.set(x, y, z);
    face.rotation.y = yaw;
    group.add(face);
  }
  return group;
}
