const LADO = 640;

/** Reduz a foto para caber bem na base e nos backups. */
export async function reduzirFoto(ficheiro) {
  let imagem;
  try {
    imagem = await createImageBitmap(ficheiro, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('Não foi possível abrir esta foto. Use uma imagem JPG ou PNG.');
  }
  const escala = Math.min(1, LADO / Math.max(imagem.width, imagem.height));
  const tela = document.createElement('canvas');
  tela.width = Math.max(1, Math.round(imagem.width * escala));
  tela.height = Math.max(1, Math.round(imagem.height * escala));
  const pincel = tela.getContext('2d');
  pincel.fillStyle = '#fff';
  pincel.fillRect(0, 0, tela.width, tela.height);
  pincel.drawImage(imagem, 0, 0, tela.width, tela.height);
  imagem.close();
  const blob = await new Promise((r) => { tela.toBlob(r, 'image/jpeg', 0.85); });
  return new Uint8Array(await blob.arrayBuffer());
}

export const enderecoFoto = (bytes) => URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }));
