/** Quem está a usar a app. O motor da base volta a verificar cada alteração. */
export const NOMES_PERFIL = {
  admin: 'Secretário',
  lideranca: 'Liderança',
};

let pessoa = null;

export const atual = () => pessoa;
export const definir = (p) => { pessoa = p; };
export const podeGerir = () => pessoa?.perfil === 'admin';
