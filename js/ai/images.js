// Turn stored Dropbox photos into small base64 JPEGs for the AI (long edge 1200px).
import * as dbx from '../dropbox.js';

export async function photoForAi(path, max = 1200) {
  const blob = await (await dbx.download(path)).blob();
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return { mediaType: 'image/jpeg', base64: canvas.toDataURL('image/jpeg', 0.85).split(',')[1] };
}
