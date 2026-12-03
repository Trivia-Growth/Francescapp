import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaPapelDeclarado } from './_shared/rota-papel-declarado.ts';

export default criarRotaPapelDeclarado(process.env, configurarDependenciasNativas);
