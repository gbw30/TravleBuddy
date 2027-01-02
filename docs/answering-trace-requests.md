# Answering a trace request

Status: operational
Authority: How the developer reads and answers what travellers send with "Ask where a place fact comes from"
Related: [requirements](requirements.md) TB-TRU-07 to TB-TRU-10, [Neon setup](neon-env-setup.md)
Last reviewed: 2027-01-01

The site can't send email, so **nothing tells you that a request came in**. Look from time to time: a request is overdue after 30 days.

1. **Read the open requests:** `npm run trace:requests`. Without `DB_TARGET` it reads the development database; travellers' requests are in production once Milestone 10 is released, and reading them needs `DB_TARGET=prod`. The first line says which database it read, how many requests are open and how many are overdue.
2. **Send the answer** from your own mailbox. Each request is printed with the address, the subject and the text, ready to copy. Keep the subject as it is: it is how you find the email later. For "Something else" there is a marked line for you to write.
3. **Close it:** `npm run trace:requests -- answered <id>`, with the same `DB_TARGET`.
4. **Clean the mailbox.** Closing a request also deletes those answered more than 90 days ago. Delete your sent answers and their replies of that age too. Go by their age, not only by the list that is printed: a request that was deleted with its trip or account is not on it, and its answer stays in your mailbox until you delete it here.

The prepared answer never says which food or allergy rule a traveller has, only that one played a part (TB-TRU-09). It leaves out the titles of other trips, and repeats the names of places, which can name a kind of food. Don't add it by hand, and don't answer a follow-up question about it by email: the traveller sees their rules when signed in.

Send the answer only to the address printed with the request. If the note asks for the traveller's own data, answer it as a request for personal data, never as the wrong form.
