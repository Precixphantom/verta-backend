# Assessment API

Every route needs a login. The level and department come from the account, not from the request.

| Step | Request | What it does |
| --- | --- | --- |
| 1 | `POST /api/aptitude/department` with `{ "department": "Arts" }` | Seniors only. Saves the department before the test. Can be changed until the test is finished. |
| 2 | `GET /api/aptitude/items` | Returns the questions. Do not send a `level`. |
| 3 | `POST /api/aptitude/submit-ratings` with `{ "ratings": [{ "item_id": 1, "rating": 4 }] }` | Rate every question once, from 1 to 5. Saves the result. |
| 4 | `GET /api/aptitude/result` | Returns the saved result at any time. |

## Two kinds of test

Every answer has a `test` field. Use it to choose which screen to show.

* `tracks`: juniors, and seniors in a department that is not ready. It works as before, including the close call step (`tie: true`, then submit again with `chosen_track`).
* `groups`: seniors in a ready department. There is no close call.

A department is ready once every one of its groups has at least 3 questions. It switches by itself.

## Result of the `groups` test

```json
{
  "test": "groups",
  "department": "Arts",
  "groups": [
    {
      "id": 14, "name": "Law, government and society", "score": 81.3, "rank": 1,
      "courses": [{ "id": 9, "name": "Law", "description": "..." }]
    }
  ],
  "message": "These are the areas in Arts to explore, starting with the ones you enjoy most."
}
```

Groups are already in order. Show the first 3 large and the rest under "Explore more".
Ignore `recommended_track`, `matches_department` and `scores` here. They only keep the older result screen working.

## Errors to handle

* 409 with `code: "DEPARTMENT_NEEDED"`: the senior has not picked a department, so send them to step 1.
* 403: the test is already finished, so show the saved result.
* 400: something in the request is wrong. The `error` text says what.

## Older screens

A request with `?level=SSS` still gets the old senior test, so the current app keeps working until the new screens are live.
The old `/questions` and `/submit` routes are gone.
