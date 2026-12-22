import { gestisci } from './gestore.ts';

const url = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '');
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const config = url && serviceRoleKey ? { url, serviceRoleKey } : null;

Deno.serve((req: Request) => gestisci(req, config));
