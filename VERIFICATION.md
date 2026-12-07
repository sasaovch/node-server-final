# Проверка итоговой работы «Список дел»

Автор — Александр Овчаренко, логин Moodle `sasaovch`. Для проверки понадобятся токен приложения и пароль учебного
SSH-пользователя из личного сообщения Moodle. Команды `curl` выполняются на компьютере проверяющего, а команды SQL —
в отдельном SSH-сеансе. [Приложение по HTTPS](https://45.132.252.206/) · [Условие задания](https://node-server.ru/m/pluginfile.php/16927/mod_forum/intro/2026-11-09-todo-students.pdf)

## 1. Персонализация и работа в браузере — 1 балл и часть HTTP-проверки

1. Откройте приложение по [HTTPS](https://45.132.252.206/) и введите токен. Сверьте логин `sasaovch` и имя «Александр Овчаренко» с профилем Moodle.
2. Откройте прогон `manual`. Найдите дело `Итоговая работа 24.10.2026: sasaovch`. Сохраните эту запись для проверки.
3. Выберите отдельный `runId`, например `browser-check-01`. Добавьте дело, переименуйте его и отметьте выполненным.
   Нажмите «Показать дела» и проверьте новое название и отметку. Удалите проверочное дело и убедитесь, что список пуст.

## 2. Защита API и проверка данных — 2 балла вместе с CRUD в браузере

В терминале с Bash или Zsh выполните следующие команды. `curl` проверяет публичный сертификат сервера.
Вводимый токен передаётся в `curl` через стандартный ввод.

```sh
BASE='https://45.132.252.206'
curl -si "$BASE/login/"
curl -si "$BASE/api/author/"

printf 'Токен API: '
read -rs API_TOKEN
printf '\n'
api() {
  printf 'header = "Authorization: Bearer %s"\n' "$API_TOKEN" |
    curl -sS --max-time 15 --config - "$@"
}

api -i "$BASE/api/author/"
api -i "$BASE/api/tasks/?runId=manual"
```

`/login/` возвращает `200`, `text/plain` и `sasaovch`. `/api/author/` без токена возвращает `401` с JSON-ошибкой,
с токеном — `200` и `login`/`fullName`. В прогоне `manual` отметьте наличие персонального дела и `ownerLogin=sasaovch`.

Для отрицательных проверок используйте корректный токен и убедитесь, что ошибки содержат строковое поле `error`
и имеют тип `application/json`.

| Проверка | Ожидаемый результат |
| --- | --- |
| `GET /api/tasks/` без `runId` | `400` |
| `GET /api/tasks/not-a-uuid/` | `400` |
| `POST /api/tasks/` с ошибочным JSON, пустым после обрезки `title`, лишним `ownerLogin` или недопустимым `runId` | `400` |
| `POST /api/tasks/` с `title` длиннее 200 символов или `runId` длиннее 64 символов | `400` |
| `PATCH /api/tasks/:id/` с `{}`, с лишним полем или со строкой в `done` | `400` |
| Любой обязательный маршрут `/api/` без токена или с неверным токеном | `401` |
| `GET`, `PATCH` или `DELETE` по отсутствующему корректному UUID с допустимым запросом | `404` |
| Обращение к данным при недоступной БД в отдельной тестовой копии | `503`, JSON с `error` |

Для проверки `503` можно запустить отдельную локальную копию с пустым `DATABASE_URL` и выполнить корректный
авторизованный `GET /api/tasks/?runId=probe`. Учебная роль предназначена для проверки данных на VPS.

## 3. Создание и изменение через API с независимым чтением в БД — 2 балла

Создайте дело в новом прогоне. Для извлечения UUID используется Python 3. Заголовки и тело POST остаются видны
в терминале.

```sh
RUN="verify-$(date +%s)"
ID=$(api -f -D /dev/stderr -X POST "$BASE/api/tasks/" \
  -H 'Content-Type: application/json' \
  --data "{\"title\":\"  Проверка API  \",\"runId\":\"$RUN\"}" |
  tee /dev/stderr |
  python3 -c 'import json, sys; print(json.load(sys.stdin)["id"])')
printf 'RUN=%s\nID=%s\n' "$RUN" "$ID"
api -i "$BASE/api/tasks/$ID/"
```

POST возвращает `201` и JSON с шестью полями. Сервер присваивает UUID, `ownerLogin=sasaovch`, начальное `done=false`
и время `createdAt` в UTC в формате ISO 8601 с `Z`. Название возвращается без крайних пробелов. GET по UUID даёт `200`.

Во втором терминале войдите по SSH и откройте `psql` без `-h`. PostgreSQL использует системную учётную запись через
локальный Unix-сокет.

```sh
ssh itmo_node05_review@45.132.252.206
```

```sh
psql -X -d itmo_node05
```

```sql
SELECT current_user, current_database();
\prompt 'UUID из первого терминала: ' task_id
\prompt 'RUN из первого терминала: ' task_run

SELECT id, "ownerLogin", title, done, "runId",
       to_char("createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt"
FROM public.tasks WHERE id = :'task_id'::uuid;
```

Ожидается пользователь `itmo_node05_review` и БД `itmo_node05`. Сверьте все шесть полей с POST. В первом терминале
измените дело через API и повторите SELECT, чтобы увидеть новое название и `done=true`.

```sh
api -i -X PATCH "$BASE/api/tasks/$ID/" \
  -H 'Content-Type: application/json' \
  --data '{"title":"Изменено через API","done":true}'
```

## 4. Независимые изменения через SQL с чтением в API — 2 балла

В `psql` измените первое дело и добавьте второе с тем же `runId`. Скопируйте UUID второго дела из вывода `\echo`.

```sql
UPDATE public.tasks SET title = 'Изменено через SQL', done = false
WHERE id = :'task_id'::uuid;

INSERT INTO public.tasks (id, "ownerLogin", title, "runId")
VALUES (gen_random_uuid(), 'sasaovch', 'Создано через SQL', :'task_run')
RETURNING id \gset sql_
\echo :sql_id
```

```sh
printf 'UUID дела из SQL: '
read -r SQL_ID
api -i "$BASE/api/tasks/$ID/"
api -i "$BASE/api/tasks/$SQL_ID/"
api -i "$BASE/api/tasks/?runId=$RUN"
```

Оба GET по UUID возвращают `200`. У первого дела видны новое название и `done=false`. Второе дело доступно через API,
а список прогона содержит обе записи. Запись из `manual` в этот список не входит.

## 5. Согласованность удаления — 1 балл

В первом терминале удалите первое дело через API. Первый DELETE должен вернуть `204` без тела. Повторный DELETE
должен вернуть `404`. Затем в `psql` проверьте, что строки больше нет, и удалите второе дело через SQL.

```sh
api -i -X DELETE "$BASE/api/tasks/$ID/"
api -i -X DELETE "$BASE/api/tasks/$ID/"
```

```sql
SELECT count(*) FROM public.tasks WHERE id = :'task_id'::uuid;
DELETE FROM public.tasks WHERE id = :'sql_id'::uuid;
\dp public.tasks
```

SELECT должен вернуть `0`. `\dp` показывает права учебной роли на чтение, вставку, изменение и удаление.
В первом терминале проверьте `404` для удалённого через SQL UUID и `200` с пустым массивом для тестового прогона.

```sh
api -i "$BASE/api/tasks/$SQL_ID/"
api -i "$BASE/api/tasks/?runId=$RUN"
unset API_TOKEN
```

## 6. Размещение, исходники и воспроизводимость — 2 балла

1. Сверьте с [README](README.md) выбранный VPS FirstByte и сравнение Helios, Timeweb Cloud и Neon Free. Отметьте
   источники и даты проверок, стоимость, ограничения и сведения о доступе. Проверьте обоснование размещения,
   структуру приложения и соответствие столбцов PostgreSQL полям JSON.
2. На момент подготовки инструкции на VPS развёрнут выпуск `084ed81685613261721d736b4f6363e0d566a81c`. Для проверки
   воспроизводимости возьмите ZIP этого выпуска из комплекта сдачи или исходники по указанному SHA, если он
   доступен в репозитории. Проверьте `package.json`, lock-файл, `.env.example` и `migrations/001_tasks.sql`.
   Запустите команды из README в чистом каталоге. Проверьте Node.js, версию PostgreSQL, успешную миграцию и запуск.
3. Для проверки сохранения данных создайте дело в локальной копии, запишите UUID, остановите и запустите Express
   с той же БД и повторите GET. UUID и поля должны совпасть. Проверку с перезапуском на VPS выполняет владелец сервера.

Для зачёта нужно подтвердить запись и чтение через ту же PostgreSQL, с которой работает приложение, и соответствие
исходников развёрнутой версии. Шаги 3–5 дают двустороннюю сверку, а шаг 6 связывает её с выпуском Git.
