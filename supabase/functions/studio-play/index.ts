import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { JWT } from "npm:google-auth-library@9.15.1";

const headers = {
  "Access-Control-Allow-Origin": "https://apanambusiness-ship-it.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store"
};
const reply = (data: unknown, status = 200) => Response.json(data, {status, headers});
const error = (message: string, code = 400) => reply({message}, code);
async function digest(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), b=>b.toString(16).padStart(2,"0")).join("");
}
Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null,{headers});
  if (req.method !== "POST") return error("POST only",405);
  try {
    const auth = req.headers.get("Authorization") || "";
    if (!auth.startsWith("Bearer ")) return error("Login करें",401);
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      {auth:{persistSession:false,autoRefreshToken:false}});
    const {data:{user},error:authError} = await db.auth.getUser(auth.slice(7));
    if (authError || !user?.email_confirmed_at) return error("पहले ईमेल सत्यापित करें",403);
    const mode = Deno.env.get("STUDIO_PLAY_MODE");
    if (!["test","live","settle"].includes(mode||"")) return error("Play भुगतान अभी शुरू नहीं हुआ है।",503);
    const key = JSON.parse(Deno.env.get("STUDIO_PLAY_SERVICE_ACCOUNT")||"{}");
    if (!key.private_key || !key.client_email) return error("Play setup अधूरा है",503);
    const account = await digest("studio-play-v1:"+user.id);
    const action = new URL(req.url).searchParams.get("action");
    const {sku,token} = await req.json();
    if (action === "restore") return reply({account});
    if (!["studio_intro_15d","studio_renew_30d"].includes(sku)) return error("Unknown product");
    if (action === "prepare") {
      if (mode === "settle") return error("नई खरीद बंद है");
      const {data,error:failure} = await db.rpc("studio_registration_status",{owner_id:user.id,env:"production"});
      if (failure) return error("स्थिति उपलब्ध नहीं है",503);
      const trial = await db.from("studio_trials").select("user_id").eq("user_id",user.id).maybeSingle();
      const paid = await db.from("studio_paid_memberships").select("user_id").eq("user_id",user.id).eq("environment","production").maybeSingle();
      if (trial.error || paid.error) return error("स्थिति उपलब्ध नहीं है",503);
      if (sku==="studio_intro_15d" && (trial.data || paid.data || data?.paid)) return error("पंजीकरण हो चुका है।");
      return reply({account});
    }
    if (action !== "verify" || typeof token !== "string" || !token || token.length>4096) return error("Bad receipt");
    const client = new JWT({email:key.client_email,key:key.private_key,scopes:["https://www.googleapis.com/auth/androidpublisher"]});
    const url = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/in.apanam.studio/purchases/products/"+sku+"/tokens/"+encodeURIComponent(token);
    const {data:p} = await client.request<{purchaseState:number;consumptionState:number;purchaseType?:number;obfuscatedExternalAccountId?:string;quantity?:number;productId?:string;regionCode?:string}>({url,timeout:12000});
    if (p.purchaseState!==0 || p.obfuscatedExternalAccountId!==account || (p.quantity??1)!==1 || (p.productId && p.productId!==sku)) return error("खरीद या खाता मेल नहीं खाता",403);
    const test = p.purchaseType===0;
    if (!test && (mode==="test" || p.purchaseType!=null || p.regionCode!=="IN")) return error("खरीद की समीक्षा आवश्यक है",409);
    if (!test) {
      const result = await db.rpc("studio_play_credit",{owner_id:user.id,sku,receipt:await digest(token)});
      if (result.error || !result.data?.paid) return error("सदस्यता नहीं जुड़ी। नई खरीद न करें। सहायता लें।",409);
    }
    // Consume only after durable credit. Test transactions never issue production credit.
    if (p.consumptionState===0) await client.request({url:url+":consume",method:"POST",timeout:12000});
    return reply({paid:!test,test});
  } catch {
    return error("पुष्टि पूरी नहीं हुई। दोबारा भुगतान किए बिना खरीद पुनः जाँचें।",503);
  }
});
