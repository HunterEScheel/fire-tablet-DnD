// The shared jaeg.click Supabase project (the same one the Guild Hexmap uses).
// Both values are public: the anon key only grants what the database's row-level
// security allows (everyone reads the bestiary; only the site admin writes).
// Fill them in from Supabase → Project Settings → API. Leave them empty and the
// Monsters tab says so instead of loading.
export const SUPABASE_URL = '';
export const SUPABASE_ANON_KEY = '';
