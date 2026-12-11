# Education pack

Part of the t-minus skill. Read this when the app runs classes, quizzes, homework, grades, tutoring or school accounts. Test on a local copy with teacher, student and parent test accounts in two classes.

- **Answer keys stay on the server.** Test: open a quiz as a student and read the page source, the JavaScript bundle and every network response before submitting. Proof: no correct answers or scoring hints until after submission.
- **Grades and submissions can't be edited by students.** Test: change a score, a submission time or an answer after submitting, through the API. Proof: refused; teacher changes are logged.
- **Deadlines and timers are enforced on the server.** Test: submit after the deadline by sending the request directly, and send a quiz answer after the timer ends. Proof: refused or marked late, as the class rules say.
- **Attempts are counted atomically.** Test: send the same "start attempt" or "submit" request 10 times in parallel. Proof: the attempt limit holds.
- **Class scoping.** Test: a student in class A opens class B's roster, grades and posts by changing IDs; a teacher of A opens B. Proof: refused.
- **Parent access is limited.** Test: as a parent, open another child's data. Proof: only their own child.
- **Student data rules** (Needs human): in the US, FERPA for school records and COPPA for under-13s; elsewhere, local data protection laws. Check current text; see `kids-teens.md` when students are minors.
- **LMS launches are verified** *(if the app integrates with an LMS through LTI)*: the launch message's signature, nonce and issuer are checked. Test: replay an old launch and send one with a changed role. Proof: both refused.
- **Accessibility** matters more here: schools often have legal duties. Run `../accessibility-and-design.md` in full.
- **Exports for schools.** Test: a teacher exports grades. Proof: only their classes, and spreadsheet cells are safe (`../security.md` 2.5).
