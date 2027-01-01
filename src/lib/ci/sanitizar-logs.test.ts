import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { sanitizar, valoresConocidos } from "../../../scripts/ci/sanitizar-logs.mjs";

// AUD-CR12-02: what the CI log artifacts may not carry. Every value here is
// made up. It lives under src/ because the unit project only looks there.

const V = "Zx9-inventado_7";
const JWT = `${"eyJ"}hbGciOiJIUzI1NiJ9.${"eyJ"}zdWIiOiJ4In0.c2lnbmF0dXJhLWRlLXBydWViYQ`;
const HEX = "0123456789abcdef0123456789abcdef";

describe("sanitizar", () => {
  it.each(["password", "passwd", "pwd", "secret", "token", "key", "apikey", "api_key", "access_key", "private_key", "credential", "PASSWORD", "Api_Key", "SUPABASE_AUTH_SECRET"])(
    "%s, with every separator, with and without quotes",
    (name) => {
      for (const line of [
        `${name}=${V}`,
        `${name}='${V}'`,
        `${name}="${V}"`,
        `${name} = ${V}`,
        `${name}: ${V}`,
        `${name}:${V}`,
        `"${name}":"${V}"`,
        `"${name}" : "${V}"`,
        `'${name}': '${V}'`,
        `{\\"${name}\\":\\"${V}\\"}`,
        `${name} ${V}`,
        `${name} '${V}'`,
        `--${name} ${V}`,
        `${name}_2=${V}`,
        `/x?a=1&${name}=${V}&b=2`,
      ]) {
        const salida = sanitizar(`antes ${line} despues`);
        expect(salida, line).not.toContain(V);
        expect(salida, line).toContain("[masked]");
        expect(salida, line).toMatch(/^antes .*despues$/);
      }
    },
  );

  it("takes the whole value: spaces, commas, escaped and doubled quotes, groups, no closing quote", () => {
    for (const [line, esperado] of [
      [`password='uno dos, tres' x`, "password='[masked]' x"],
      [`"password":"uno\\"dos" ,"x":1`, `"password":"[masked]" ,"x":1`],
      [`password 'uno''dos' x`, "password '[masked]' x"],
      [`password=uno,dos&tres x`, "password=[masked] x"],
      [`password="uno dos`, `password="[masked]`],
      [`"tokens":["uno","dos"],"x":1`, `"tokens":[[masked]],"x":1`],
      ["Key (email, token)=(a, uno) already exists", "Key (email, token)=([masked]) already exists"],
      ["Key (token, email)=(uno, a) already exists", "Key (token, email)=([masked]) already exists"],
      ["ALTER ROLE x PASSWORD TO 'uno'", "ALTER ROLE x PASSWORD TO '[masked]'"],
      [`"pin_token":12345,"x":1`, `"pin_token":[masked],"x":1`],
    ]) {
      expect(sanitizar(line), line).toBe(esperado);
    }
  });

  it.each([
    ["Authorization, bearer", `Authorization: Bearer ${V}`],
    ["Authorization, basic", `Authorization: Basic dXN1YXJpbzpjbGF2ZQ==`, "dXN1YXJpbzpjbGF2ZQ"],
    ["Authorization, any scheme", `authorization: AWS4-HMAC-SHA256 Credential=${V}, Signature=${V}`],
    ["Authorization, JSON", `{"authorization":"Bearer ${V}","x":1}`],
    ["Bearer alone", `sent bearer ${V}`],
    ["Basic alone", `sent Basic dXN1YXJpbzpjbGF2ZQ==`, "dXN1YXJpbzpjbGF2ZQ"],
    ["Cookie", `Cookie: tema=oscuro; otra=${V}`],
    ["Set-Cookie, JSON", `{"set-cookie":"otra=${V}; Path=/","x":1}`],
    ["session cookies alone", `sb-127-auth-token.0=${V}; tsm-actividad=${V}`],
    ["JWT", `sesion ${JWT} fin`, JWT.slice(3, 20)],
    ["JWT signature", `sesion ${JWT} fin`, JWT.split(".")[2]],
    ["sb_secret_", `usa sb_secret_${V}`],
    ["sb_publishable_", `usa sb_publishable_${V}`],
    ["sbp_", `usa sbp_${HEX}`, HEX],
    ["URL code", `GET /callback?code=${V}&x=1`],
    ["connection URL", `postgres://usuario:${V}@db:5432/postgres`],
    ["connection URL, odd password", `postgresql://usuario:a/b@${V}@db:5432/postgres`],
    ["another URL", `https://usuario:${V}@host/x`],
    ["bcrypt", `fila $2a$10$${"a".repeat(53)}`, "a".repeat(20)],
    ["argon2", `fila $argon2id$v=19$m=65536,t=3,p=4$c2FsdA$${V}`],
    ["scrypt", `fila $scrypt$ln=16,r=8,p=1$c2FsdA$${V}`],
    ["scrypt, Firebase", `fila $fbscrypt$v=1,n=14,r=8,p=1$c2FsdA$${V}`],
    ["SCRAM", `fila SCRAM-SHA-256$4096:c2FsdA==$${V}:${V}`],
    ["md5", `fila md5${HEX}`, HEX],
    ["email", "aviso a persona.uno+x@correo.example fin", "persona"],
    ["email in a URL", "GET /x?email=eq.persona%40correo.example", "persona"],
  ])("%s", (_que, line, secreto: string = V) => {
    const salida = sanitizar(line);
    expect(salida).not.toContain(secreto);
    expect(salida).toMatch(/\[masked\]|\[email\]/);
  });

  it("a private key over several lines", () => {
    const pem = ["antes", "-----BEGIN RSA PRIVATE KEY-----", V, V, "-----END RSA PRIVATE KEY-----", "despues"].join("\n");
    expect(sanitizar(pem)).toBe("antes\n[masked]\n[masked]\n[masked]\n[masked]\ndespues");
  });

  it.each([
    `2026-12-31T16:00:33.767416233Z {"level":"info","msg":"GoTrue API started on: 0.0.0.0:9999","version":"v2.196.0"}`,
    `{"level":"info","login_method":"password","metering":true,"msg":"Login","status":200}`,
    `172.18.0.1 - - [31/Dec/2026:16:00:46 +0000] "POST /auth/v1/token?grant_type=password HTTP/1.1" 200 1217 "-" "node"`,
    `"GET /rest/v1/profiles?select=estado_cuenta%2Cdebe_cambiar_password&id=eq.00000000-0000-4000-8000-000000000001 HTTP/1.1" 200`,
    `ERROR:  duplicate key value violates unique constraint "comunicados_pkey"`,
    `DETAIL:  Key (id)=(00000000-0000-4000-8000-000000000001) already exists.`,
    `id uuid primary key default gen_random_uuid(), persona uuid, foreign key (persona) references public.profiles (id)`,
    `FATAL:  password authentication failed for user "supabase_auth_admin"`,
    `{"error":"400: Invalid Refresh Token: Refresh Token Not Found"}`.replace("Token: Refresh Token Not Found", "session"),
    `FATAL:  the database system is starting up`,
    `Database error checking email`,
    `/supabase_auth_TSM-APP restarts=0 oom=false`,
    ``,
  ])("leaves an ordinary line as it is: %s", (line) => {
    expect(sanitizar(line)).toBe(line);
  });
});

const ENTORNO = {
  JWT_SECRET: "jwt-de-prueba-con-mas-de-32-caracteres",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-de-prueba-0001",
  SUPABASE_SERVICE_ROLE_KEY: "servicio-de-prueba-0001",
  SESSION_SECRET: "sesion-de-prueba-0001",
  S3_PROTOCOL_ACCESS_KEY_SECRET: HEX,
  DB_URL: "postgresql://postgres:cl%40ve@127.0.0.1:54322/postgres",
  E2E_GENERATED_PASSWORDS: 'Temporal"1a\nTemporal&2b\n',
};

describe("the values the job knows", () => {
  it("are masked wherever they are, also as a URL or JSON writes them", () => {
    const conocidos = valoresConocidos(ENTORNO);
    const texto = `${ENTORNO.JWT_SECRET} x${HEX}x cl@ve cl%40ve Temporal"1a Temporal\\"1a Temporal&2b Temporal%262b`;
    expect(sanitizar(texto, conocidos)).toBe("[masked] x[masked]x [masked] [masked] [masked] [masked] [masked] [masked]");
  });

  it("a missing one stops it, by name only", () => {
    expect(() => valoresConocidos({ ...ENTORNO, JWT_SECRET: "" })).toThrow("Missing from the environment: JWT_SECRET");
  });
});

describe("the command", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "sanitizar-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const script = path.resolve("scripts/ci/sanitizar-logs.mjs");
  const crudo = path.join(dir, "crudo");
  mkdirSync(crudo);
  writeFileSync(path.join(crudo, "auth.log"), `inicio\npassword=${V} ${ENTORNO.SESSION_SECRET}\n`);
  const env = { PATH: process.env.PATH, ...ENTORNO } as unknown as NodeJS.ProcessEnv;

  it("writes the masked files and prints no value", () => {
    const salida = execFileSync(process.execPath, [script, crudo, path.join(dir, "limpio")], { env, encoding: "utf8" });
    expect(readFileSync(path.join(dir, "limpio", "auth.log"), "utf8")).toBe("inicio\npassword=[masked] [masked]\n");
    for (const valor of [V, ...valoresConocidos(ENTORNO)]) expect(salida).not.toContain(valor);
  });

  it("without the known values it exits 1 and leaves no file", () => {
    const { status, stderr } = spawnSync(process.execPath, [script, crudo, path.join(dir, "nada")], {
      env: { ...env, DB_URL: "" },
      encoding: "utf8",
    });
    expect(status).toBe(1);
    expect(stderr).toContain("DB_URL");
    expect(existsSync(path.join(dir, "nada"))).toBe(false);
    expect(existsSync(path.join(dir, "nada.partial"))).toBe(false);
  });
});
