# acsesuar_tjk__

MVP-и мағозаи интернетии электроника бо Tajik/Russian/English UI.

## Роҳандозӣ

```powershell
npm start
```

Сайт дар `http://127.0.0.1:3000` дастрас аст. Барои порти дигар:

```powershell
$env:PORT=3100
npm start
```

## Насби админ

Маълумоти админ танҳо тавассути environment variables насб мешавад ва дар source/log сохта намешавад:

```powershell
$env:ACSESUA_ADMIN1_PHONE="..."; $env:ACSESUA_ADMIN1_CODE="..."
$env:ACSESUA_ADMIN2_PHONE="..."; $env:ACSESUA_ADMIN2_CODE="..."
$env:ACSESUA_ADMIN3_PHONE="..."; $env:ACSESUA_ADMIN3_CODE="..."
npm start
```

Ҳангоми воридшавии аввал система тағйири паролро талаб мекунад. Паролҳо бо PBKDF2-SHA256 + salt ҳаш мешаванд.

Барои 2FA, Base32 TOTP secret-и ҳар як админро ба environment variable-и
`ACSESUA_ADMIN1_TOTP_SECRET`, `ACSESUA_ADMIN2_TOTP_SECRET` ё
`ACSESUA_ADMIN3_TOTP_SECRET` гузоред. Инчунин майдони `Коди 2FA` дар воридшавии админ бояд пур карда шавад.

Тарзи танзим дар UI:
1. Ба панели админ ворид шавед.
2. Дар омор тугмаи **Танзими 2FA**-ро пахш кунед.
3. Secret ё линкро ба Google/Microsoft Authenticator илова кунед.
4. Коди 6-рақамаи ҷориро дар майдони талабшуда ворид кунед ва **Фаъол кардани 2FA**-ро пахш кунед.

Коди 2FA рамзи ҳар 30 сония тағйирёбандаест; он password ё коди ибтидоии админ нест.

## База ва ҳифзи маълумот

- База: `data/store.db`
- Расидҳо: `data/uploads/`
- База ва uploads ба git илова намешаванд.
- Раванди пардохти дастӣ: receipt ҳамчун акс бор мешавад, аммо танҳо админ онро назорат карда тасдиқ/рад мекунад.
- Душанбе Сити ва ExpressPay то гирифтани API-и расмӣ бо дастӣ кор мекунанд.

## API-ҳои асосӣ

- `GET /api/products`
- `GET /api/categories`
- `GET /api/regions`
- `POST /api/orders`
- `POST /api/payments/receipt`
- `POST /api/chat/threads`
- `/api/auth/admin/*`
- `/api/admin/*`
