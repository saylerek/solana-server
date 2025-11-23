let heliusApiKeys = [
  'ab23fd91-6e46-40b8-a3a0-5f3cd90b2748', // sulicejy@fxzig.com
  'a9528154-4594-4c52-8f61-02d05424e341', // dakocyso@fxzig.com
  '556fdfb7-3d4d-4cee-b982-b6910a509733', // zuqiruzu@forexnews.bg
  '8ae2b98b-ec2a-4e20-a954-5cc80895c775', // qodafywi@forexnews.bg
  '15cb940a-81e9-4b73-89f2-76c881b0415f', // golytiwe@fxzig.com
  'f0f193c9-ae33-42b5-9bc9-3e120590cd14', // qecyculo@forexnews.bg
  '853ddfc7-90b9-48c3-8fef-693ba73fff96', // risaqete@fxzig.com
  'f22199c6-fc8f-4bdc-b301-c12acf07022a', // luhywi@forexnews.bg
  '6816f70e-2fb8-4453-8c39-59533d894d20', // sipihaba@forexzig.com
  'ce1cf5fe-3910-4be9-afe9-608cb606d7ea', // cucepomi@fxzig.com
  '15427d92-f85e-4d0f-9989-78766dcdd3f3', // myjisipo@forexzig.com
  'a8b70f25-fab2-47d8-8c8e-a31cf25eeb2b', // cojado@forexzig.com
  'df0d3c6d-9f2e-4378-9b19-65e71c4f2e6b', // qigotasi@forexnews.bg
  '72ce9135-2bbf-4c50-afdd-d52b868f5dec', // fyqiqage@fxzig.com
  'c21ea007-02a5-4878-b5a0-5444d6f044eb', // vudiwuni@forexzig.com
  // Nowe klucze:
  'e4f1fced-e262-42dd-a79a-568f8fb15fad',
  'e6e489ec-2fff-4fb5-b4b6-72f904ee178c',
  '248d2457-7b45-4a8c-a74f-6078fce674fa',
  'ca4124a6-3028-4b86-b7fd-bb4975d05c8a',
  'ee50c811-ef70-46a7-8544-0ae4725c3a5e',
  'd70fcdd9-66cd-43fe-aad0-afd92c34e4d3',
  'b65dee36-b670-4b76-ae16-65b11da9d0f7',
  '9fcc9214-0afb-4532-8e43-b87c0a7b9b00',
  '9b461f4c-3b07-4b68-91c9-913c946731d7',
  '5588919a-8ebf-475f-9e6b-b6fd35192065',
  'e1ac94b9-13ef-486d-9a30-902566fecc95',
  'ae281574-858f-421e-a906-85527e05529f',
  '383be43f-49dd-4827-b01a-f9b1eec4dbf6',
  '864ba0e3-7991-4664-90a5-809622705733',
  '53329831-1d67-4a6a-9098-aabd53986a14'
];


let callCounter = 0;

export function getHeliusApiKey() {
  const index = Math.floor(callCounter / 2) % heliusApiKeys.length;
  const apiKey = heliusApiKeys[index];
  callCounter++;
  console.log('Korzystanie z API-KEY: ', apiKey);
  return apiKey;
}