import { criarRotaConvitesFamiliares } from './_shared/rota-convites-familiares.ts';

export const config = { path: '/api/admin/convites-familiares' };

export default criarRotaConvitesFamiliares(process.env);
