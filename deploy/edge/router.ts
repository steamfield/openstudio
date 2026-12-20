/** Bindings supplied to the static demo router at deployment. */
export interface RouterEnv {
  ASSETS: { fetch(request:Request):Promise<Response> };
  OPENSTUDIO_ORIGIN?:string;
  OPENSTUDIO_ORIGIN_SECRET?:string;
}

/** The Worker is only entered ahead of assets for the server paths in wrangler.jsonc. */
export default {
 async fetch(_request:Request,_env:RouterEnv):Promise<Response>{
    throw new Error('Router not implemented');
 }
};
