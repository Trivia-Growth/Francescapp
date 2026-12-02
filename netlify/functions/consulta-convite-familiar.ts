import { criarRotaConsultaConviteFamiliar } from './_shared/rota-consulta-convite-familiar.ts';

export const config = { path: '/api/admin/convites-familiares/consulta' };

export default criarRotaConsultaConviteFamiliar(process.env);
