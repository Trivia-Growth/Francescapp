import { criarRotaCancelarConviteFamiliar } from './_shared/rota-cancelar-convite-familiar.ts';

export const config = { path: '/api/admin/convites-familiares/cancelamento' };

export default criarRotaCancelarConviteFamiliar(process.env);
