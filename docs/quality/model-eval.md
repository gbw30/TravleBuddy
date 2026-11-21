# Model evaluation

Model: claude-haiku-5-5. Cases: 43. Correct: 41 (95%).
Tokens: 120489 in, 2785 out. Cost: $0.0134.

| Category | Correct | Cases |
| --- | --- | --- |
| answer | 6 | 6 |
| other_words | 7 | 7 |
| commitment | 4 | 4 |
| go_to | 4 | 4 |
| facts | 6 | 6 |
| statement | 3 | 3 |
| skip | 2 | 3 |
| none | 3 | 3 |
| tricky | 6 | 7 |

## Failing cases

- "no preference" (skip; wrong: type, topic, values)
  - expected `{"type":"skip"}`
  - got `{"type":"taste","topic":"atmosphere","values":["either"]}`
- "a week in Paris starting next March" (tricky; wrong: startDate, timeOfYear)
  - expected `{"type":"facts","cities":["Paris"],"startDate":"2027-03-01","lengthNights":7}`
  - got `{"type":"facts","cities":["Paris"],"lengthNights":7,"timeOfYear":3}`
