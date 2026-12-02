import { AccountPasswordIssue } from "@/lib/site/shop/account/account-types";

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_PEPPER_MIN_LENGTH = 32;
export const PASSWORD_LOCAL_PART_MIN = 4;
const PASSWORD_REPEAT_MIN = 2;
const EMAIL_AT = "@";
const NORMAL_FORM = "NFKC";

export const PasswordFailure = {
  PepperMissing: "account_password_pepper_missing",
  PepperTooShort: "account_password_pepper_too_short",
  SignInFailed: "account_password_sign_in_failed",
  SetFailed: "account_password_set_failed",
  RemoveFailed: "account_credential_remove_failed",
  StepUpRequestFailed: "account_step_up_request_failed",
  StepUpVerifyFailed: "account_step_up_verify_failed",
  StepUpEnqueueFailed: "account_step_up_enqueue_failed",
  GlobalBudget: "account_password_global_budget",
  BlockBudget: "account_password_block_budget",
  StepUpRequestGlobalCap: "account_step_up_request_global_cap",
} as const;

export type PasswordPepperProblem =
  typeof PasswordFailure.PepperMissing | typeof PasswordFailure.PepperTooShort;

const COMMON_PASSWORDS: ReadonlySet<string> = new Set([
  "1234567890",
  "12345678910",
  "0123456789",
  "9876543210",
  "0987654321",
  "1q2w3e4r5t",
  "1qaz2wsx3edc",
  "1q2w3e4r5t6y",
  "qwertyuiop",
  "qwertyuiop1",
  "asdfghjkl1",
  "asdfghjklç",
  "asdfghjkl;",
  "zxcvbnm123",
  "qazwsxedcrfv",
  "qwerty1234",
  "qwerty12345",
  "qwertyuiopasdfghjkl",
  "abcdefghij",
  "abcdefghijk",
  "abcd123456",
  "abc1234567",
  "abcabcabcabc",
  "aaaaaaaaaa",
  "0000000000",
  "1111111111",
  "1212121212",
  "1231231231",
  "123123123123",
  "123456123456",
  "123456789a",
  "123456789abc",
  "a123456789",
  "a1b2c3d4e5",
  "q1w2e3r4t5",
  "q1w2e3r4t5y6",
  "iloveyou123",
  "iloveyou12",
  "iloveyou1234",
  "iloveyou!!",
  "ilovemyself",
  "ilovegod123",
  "letmein123",
  "letmein1234",
  "welcome123",
  "welcome1234",
  "welcome12345",
  "trustno1234",
  "football123",
  "baseball123",
  "basketball",
  "superman123",
  "batman1234",
  "princess123",
  "princess12",
  "sunshine123",
  "sunshine12",
  "monkey1234",
  "dragon1234",
  "master1234",
  "shadow1234",
  "michael123",
  "charlie123",
  "jennifer12",
  "jordan2323",
  "starwars123",
  "pokemon123",
  "minecraft1",
  "minecraft123",
  "fortnite123",
  "changeme123",
  "changeme12",
  "administrator",
  "administrador",
  "admin12345",
  "admin123456",
  "root123456",
  "test123456",
  "testtest12",
  "default1234",
  "guest12345",
  "user123456",
  "login12345",
  "passw0rd12",
  "p@ssw0rd12",
  "p@ssword12",
  "p@55w0rd12",
  "senha12345",
  "senha123456",
  "senha@12345",
  "mudar12345",
  "mudar@12345",
  "palavrapasse",
  "palavra-passe",
  "minhasenha",
  "minhasenha1",
  "minhasenha123",
  "minhasenha12",
  "tudobem123",
  "amorzinho123",
  "euteamo1234",
  "eutamo1234",
  "teamo12345",
  "teamo123456",
  "benfica1904",
  "benfica2020",
  "sporting1906",
  "sporting123",
  "fcporto1893",
  "portugal123",
  "portugal2020",
  "portugal12345",
  "lisboa12345",
  "flamengo123",
  "corinthians",
  "corinthians1910",
  "palmeiras1914",
  "brasil12345",
  "brasil2020",
  "brasileiro1",
  "gabriel1234",
  "mariana1234",
  "joaozinho123",
  "mypassword",
  "mypassword1",
  "mypassword12",
  "mypassword123",
  "newpassword",
  "newpassword1",
  "newpassword12",
  "newpassword123",
  "password12",
  "password123",
  "password1234",
  "password12345",
  "password123456",
  "password1!",
  "password!123",
  "password2020",
  "password2021",
  "password2022",
  "password2023",
  "password2024",
  "password2025",
  "password2026",
  "passwordpassword",
  "secretsecret",
  "secret12345",
  "secret123456",
  "supersecret",
  "mysecret123",
  "computer123",
  "internet123",
  "internet1234",
  "whatever123",
  "freedom1234",
  "mustang1234",
  "access14141",
  "hello12345",
  "hello123456",
  "helloworld",
  "helloworld1",
  "helloworld123",
  "testing123",
  "testing1234",
  "memoriaprint",
  "memoriaprint1",
  "memoriaprint123",
]);

const COMMON_ROOTS: ReadonlySet<string> = new Set(
  [
    "abc abcd abcdef abcdefg abcdefgh abril admin administrador administrator agosto aguia",
    "algarve always amanda amazon america amigo amigos amor amore amorzinho ana andre andrew",
    "android angel anjo antonio anything apple april arcoiris arsenal asdfgh asdfghjkl ashley",
    "august autumn azerty baby babygirl banana barcelona baseball basketball batman bear",
    "beatriz bemvindo benfica bianca boavista botafogo boxing braga brasil brazil brother",
    "bruno cachorro cafe cao carlos carolina cat catarina cavalo changeme charlie chelsea",
    "cherry chocolate coffee coimbra computador computer corinthians cristiano cruzeiro",
    "daniel december default dezembro diogo dog domingo dragao dragon eagle europa everything",
    "facebook familia family faro father fcporto february felipe ferrari fevereiro fish",
    "flamengo flor flower fluminense football ford forever fortnite freedom friday friend",
    "friends futebol gabriel gato goku golf google gremio guest harley hello hockey hola",
    "honda honey horse hugo hunter iloveyou ines instagram inter internet inverno iphone irma",
    "irmao janeiro january jennifer jessica joana joao jordan jose julho july june junho",
    "juventus killer king leao lemon letmein liberdade linux lion lisboa liverpool lobo login",
    "love lovely lover loveyou lucas luigi macaco madrid mae magic maio mama manchester",
    "manuel march marco maria mariana mario marta master mateus matrix may memoria",
    "memoriaprint mercedes messi mestre michael miguel milan minecraft minhasenha monday",
    "monkey mother mudar mudar123 mustang mypassword naruto netflix never newpassword neymar",
    "nicole ninja nothing november novembro nunca nuno october ola orange outono outubro pai",
    "palavra palmeiras papa pass passw0rd password passwort patricia paulo pedro peixe",
    "pikachu pirate pokemon porsche porto portugal portuguesa primavera prince princesa",
    "princess principe print prints qazwsx qazwsxedc quarta queen quinta qwerty qwertyui",
    "qwertyuiop rafael rainbow rainha ranger realmadrid rei ricardo rio riodejaneiro robert",
    "roblox ronaldo root rui sabado samsung sandra santos saopaulo sara saturday secret",
    "segredo segunda sempre senha senhas september setembro sexta shadow sister soccer sofia",
    "sol sombra something sonic spiderman sporting spring starwars summer sunday sunshine",
    "superman susana sweetie sweety teamo teamoo tennis terca teresa test teste testing",
    "thomas thursday tiago tiger tigre toyota trustno trustno1 tuesday urso user vanessa",
    "vasco verao wednesday welcome whatever whatsapp windows winter wizard wolf yamaha",
    "youtube zelda zxcvbn zxcvbnm",
  ].flatMap((line) => line.split(" ")),
);

const COMMON_FRAGMENTS: readonly string[] = [
  "password",
  "passw0rd",
  "qwerty",
  "123456",
  "letmein",
  "iloveyou",
  "memoriaprint",
  "palavrapasse",
];

const COMMON_FRAGMENT_MIN_SHARE = 0.5;
const COMMON_ROOT_PATTERN =
  /^(\p{L}{3,})(?:\d{1,8}[^\p{L}\p{N}\s]{0,3}|[^\p{L}\p{N}\s]{1,3}\d{0,8})$/u;

const PEPPER_ENCODER = new TextEncoder();

export const normalizePassword = (password: string) => password.normalize(NORMAL_FORM);

const lengthOf = (value: string) => Array.from(value).length;

const isRepeatedCharacter = (value: string) => {
  const characters = Array.from(value);
  return (
    characters.length >= PASSWORD_REPEAT_MIN && characters.every((item) => item === characters[0])
  );
};

const isDominatedByFragment = (lower: string, size: number) =>
  COMMON_FRAGMENTS.some(
    (fragment) => lower.includes(fragment) && fragment.length >= size * COMMON_FRAGMENT_MIN_SHARE,
  );

const isCommonRootWithTail = (lower: string) => {
  const root = COMMON_ROOT_PATTERN.exec(lower)?.[1];
  return root !== undefined && COMMON_ROOTS.has(root);
};

export const emailLocalPart = (email: string) => {
  const normalized = email.normalize(NORMAL_FORM).trim().toLowerCase();
  const at = normalized.lastIndexOf(EMAIL_AT);
  return at > 0 ? normalized.slice(0, at) : "";
};

export const checkPasswordPolicy = (
  password: string,
  email: string,
): AccountPasswordIssue | null => {
  const normalized = normalizePassword(password);
  const size = lengthOf(normalized);
  if (size < PASSWORD_MIN_LENGTH) return AccountPasswordIssue.TooShort;
  if (size > PASSWORD_MAX_LENGTH) return AccountPasswordIssue.TooLong;
  const lower = normalized.toLowerCase();
  if (
    COMMON_PASSWORDS.has(lower) ||
    isRepeatedCharacter(lower) ||
    isDominatedByFragment(lower, size) ||
    isCommonRootWithTail(lower)
  ) {
    return AccountPasswordIssue.Common;
  }
  const local = emailLocalPart(email);
  if (lengthOf(local) >= PASSWORD_LOCAL_PART_MIN && lower.includes(local)) {
    return AccountPasswordIssue.ContainsEmail;
  }
  return null;
};

export const passwordPreHash = async (pepper: string, password: string): Promise<string> => {
  const key = await crypto.subtle.importKey(
    "raw",
    PEPPER_ENCODER.encode(pepper),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    PEPPER_ENCODER.encode(normalizePassword(password)),
  );
  return btoa(String.fromCharCode(...new Uint8Array(mac)));
};

export const PASSWORD_PRE_HASH_PATTERN = /^[A-Za-z0-9+/]{43}=$/;
