# Studio VM: Classes, batches and students. Admin guide

Everything below is done in the admin panel. No developer is needed for day-to-day work.

## Before the first release (once)
1. **Back up the database.** In MongoDB Atlas: Clusters, Backup, Take snapshot now (or `mongodump`). The release only **adds** new collections and fields. Nothing existing is changed or removed.
2. **Try it on staging first.** Point a copy of the site at a copy of the database (a restored snapshot) and run through the checklist at the bottom of this guide.
3. Deploy. The new collections are created automatically.
4. Optional: run `npm run db:kathak` once to create the Kathak program and its Kids and Adults batches (details below). You can also create them by hand with this guide.

## Quick start: launch a new dance style or program (for example Hip Hop, Bhangra, Yoga)
Nothing is specific to Kathak. Every step below is done in the admin panel; no developer is needed.
1. **Team and instructors:** add the instructor with a photo, biography, qualifications and specializations. Tick the programs they teach. Set the status to **Active** when the profile is ready.
2. **Services:** add the program (for example *Hip Hop*), set **Booking type = Batch registration**, add the description, photo, audience and category, and set it to **Published**.
3. **Batches:** create one batch per age group or skill level (for example *Kids Hip Hop 8 to 12*, *Adult Beginner*). Choose the program and instructor, set the days and times, the age range, the minimum and maximum number of students, and the status.
4. **Fees:** type the fee plans (one per line), the skill levels, the launch offer and its dates, and the payment hold hours.
5. **Open it:** set the batch status to **Registrations open**. The batch appears on the Register page and on the instructor's profile with the schedule, fee structure and a Register Now button. Use **Coming soon** first if you want people to express interest, **Paused** to stop registrations for a while, and **Open registrations** to reopen.
6. From then on everything works as for Kathak: Interac instructions, a 24 hour hold, payment verification in admin, receipts, automatic release of expired holds, waiting list, the minimum-students notice and monthly billing.
Tip: use **Duplicate batch** or **Duplicate** on a service to copy an existing setup and only change what differs.

## 1. Programs (Services)
Programs are the things you offer: Kathak, Bollywood, Chess, a workshop... Open **Services**.
- **Add a service**, set **Booking type = Batch registration** for ongoing classes with batches, a waiting list and monthly fees.
- Fill in the name, description, photo, audience, age information, skill levels, how often, and the category.
- Set it to **Published** when ready. **Duplicate** copies a program as a new draft.
- Booking type **Class** is still available for one-off sessions, **Rental** and **Enquiry** work as before.

## 2. Instructors (Team and instructors)
Open **Team and instructors**.
- Add unlimited instructors: photo, biography, qualifications, specializations.
- Tick the **programs** they teach, and add their **availability** by day and time.
- **Status:** Draft (hidden), Active (shown on the website) or Inactive (left or on leave: the profile is hidden, but classes, payments and earnings stay on record). Use **Date left** if someone leaves. Prefer Inactive over Delete.
- Choose whether they show on the **homepage** and on **Instructors & Classes**.
- **Revenue sharing** (only you see this): percentage of fees received, a fixed amount per hour, or a fixed amount per session.

## 3. Batches
Open **Batches**, then **Create a batch**.
- Choose the **program**, name the batch (for example *Kids Batch 1*), pick the **instructor**.
- **Audience, age range, level.** **Minimum enrolment** and **maximum capacity**.
- **Weekly schedule:** up to 4 day and time rows (for example Wednesday 19:00 to 20:00).
- **Tentative start date:** for your planning only. It is never shown on the website, which keeps saying "Start date will be confirmed by email" until you confirm the real date (section 5).
- **Skill levels:** type the levels students can choose, separated by commas (for example `Beginner, Intermediate, Advanced`).
- **Fee plans:** one per line, in the form `Plan name | Level (or All) | amount | month, session or package | classes`. Examples: `Monthly | Beginner | 60 | month | 4`, `Monthly | Advanced | 90 | month | 4`, `Drop-in | All | 25 | session`. Students choose their level and fee plan when they register, and the full list is shown on the class listing and the registration page. You can add, change or remove plans at any time; students who already registered keep the plan and price they signed up at.
- **Extending or changing the offer:** open the batch, change *Offer ends* (or the price) and press Save. No developer is needed. Leave *Offer starts* empty so people who register and pay before the official start are covered too. Students who already registered keep the price they signed up at.
- **New Year Grand Launch Offer (or any offer):** name, first-month price, classes included, start and end date. **The offer replaces the first month of a monthly plan only, and covers the student's first four classes whenever the batch actually starts. From the second billing cycle (when you bill the next month) the plan's regular fee applies.** After the end date, new registrations pay the regular fee from the start.
- **Payment hold (hours):** how long a new registration keeps its spot while the Interac e-Transfer is awaited. The default is 24 hours; change it per batch.
- **Trial class:** free or paid, adds a Book a trial button.
- **Status:** Draft, Coming soon, Registrations open, Batch full, Waitlist only, Paused, Archived.
- **Duplicate batch** makes a draft copy to adjust.

### What happens as people register
1. The student or parent picks their level and fee plan and registers. The page shows the amount to send now (the launch offer price for the first month, with tax if tax is on), the Interac e-Transfer email address and their **unique reference** (for example KV-AB12CD). The same details are emailed.
2. Their registration is **On Hold - awaiting payment** and the spot is reserved for the payment hold (24 hours by default). Holds count toward capacity, so the spot cannot be taken by someone else.
3. You see the Interac e-Transfer arrive, open the registration and press **Verify payment and confirm**. This records the payment, confirms the place and emails the confirmation and receipt.
4. If no payment arrives in time, the hold **expires by itself** (the student is emailed), the spot is released, and the first person on the **waiting list** is offered it with a new hold and the payment instructions.
- When confirmed students plus active holds reach the maximum, the batch closes by itself (status Batch full) and new applicants join the **waiting list**.
- If someone cancels or a hold expires, the spot reopens by itself, but only if the system closed the batch. A batch you closed yourself stays closed.
- **Minimum reached:** when the number of confirmed, fully paid registrations reaches the batch minimum, you get an email and a green notice on the batch page. Then confirm the start date (section 5).
- If a family says they paid just after the hold ended, open the registration: use **Verify payment and confirm** (works while a spot is still free) or **Extend hold**.
- **No new batch is ever created automatically.** When you approve a new batch, press **Announce to waitlist and interested** to tell them.
- Two people can never take the last spot together: confirmations are checked one at a time.

## 4. Registrations and students
- **Registrations:** every person who registered, joined a waiting list or expressed interest. Filter by Pending, Confirmed, Paid, Unpaid, Waitlisted, Cancelled. Registration status and payment status are separate.
- Filter by On hold, Pending, Confirmed, Balance due, Waitlisted, Released (hold expired), Cancelled. The red number next to Registrations counts those awaiting payment or review.
- Open a registration to **Verify payment and confirm**, **Extend hold**, **Release hold now**, **Move to waiting list**, **Cancel**, **Transfer to another batch**, add discounts or credits, set a custom price (0 = complimentary place), add internal notes, or mark the student inactive.
- **Add a student manually** (phone or walk-in) from the Registrations page or a batch page.
- The same student cannot be registered twice for the same batch. One parent can register several children, and one student can join several programs.
- **Students** shows each student with their programs, payments and balance. Only signed-in admins can see this.

## 5. Start date, schedule and attendance
On a batch page:
0. **Moving the date earlier or later:** open the batch, change the first class date, keep *remove the upcoming sessions made for the old date* ticked, and press *Update start date*. The old upcoming sessions are cancelled, new ones are created from the new date, and the students get a "start date changed" email. Payments and registrations are not affected.
1. **Confirm start date:** enter the first class date and how many classes to create (for example 4 for the launch offer), add holiday dates to skip, and tick *Email registered students*. This creates the weekly sessions and sends the start-date email.
2. Sessions are checked against **studio rentals, other classes and the instructor's other classes**. Clashes are skipped and listed.
3. A batch with no confirmed start date and no sessions **does not block studio rentals.** Creating sessions is what reserves the studio.
4. Under **Class sessions and attendance** open a date to: mark **attendance**, **reschedule**, **cancel** (with a reason, emailing students), or set a **substitute instructor**. Use **Add a makeup class** for extra sessions.

## 6. Payments, monthly fees, balances, refunds and credits
Interac details (the e-Transfer email address and instructions) are the same ones used for rentals, under **Website settings**.

On a registration page:
- **Verify payment and confirm** (for students on hold): enter the amount received and the date. The place is confirmed and the student is emailed a confirmation with the receipt number.
- **Record a payment or refund** (Interac or other): partial payments, extra payments and refunds are all supported. Each payment has a printable receipt (use the browser's Print to save as PDF).
- **Credits and discounts:** under *Discounts and notes*, enter a **Credit applied** to keep money on account instead of refunding it. It reduces what the student owes. A **Custom price** of 0 makes a place complimentary.
- **Email payment request** and **Send reminder** email the balance due with the Interac details and reference.
- Student fees include tax only if tax is turned on in Website settings.

**Subsequent months (no re-registration needed).** On the batch page, open **Monthly billing and balances**:
1. Enter the period (for example *February 2027*) and the payment due date, and press **Bill this month**. Every confirmed student is charged their own plan's regular monthly fee and emailed a payment request. A month can only be billed once per student.
2. To charge one student only (or add any extra fee), use **Charge the next month** on their registration page.
3. When the Interac payment arrives, record it on the student's page. Their balance and receipts update; overdue charges are marked on their page.
4. **Remind everyone with a balance** on the batch page emails every student who still owes money.

## 7. Revenue and instructor payouts
Open **Revenue & payouts** and choose a month.
- Totals use payments you recorded, **excluding tax**, **after refunds**. Credits and discounts reduce what is due.
- Per instructor: fees received, classes taught, hours, and earnings by their rule (percentage, hourly or per session). Studio VM's share is what is left.
- Mark each payout **Pending** or **Paid**.
- Studio rentals are not part of this report.

## 8. Email templates
Open **Email templates**. All ten emails can be edited: registration acknowledgement and confirmation, waiting list, start-date announcement, payment request, payment confirmation, payment reminder, class cancelled, class rescheduled, and new batch available. Placeholders such as `{{student}}` and `{{schedule}}` are filled in automatically. **Reset to default** restores the original wording. Emails to a whole batch are sent one by one, so students never see each other's addresses.

## 9. Class dashboard and exports
**Class dashboard** shows active students, new and pending registrations, active batches, batches near capacity, waiting lists, upcoming classes, outstanding payments, this month's revenue, instructor earnings and Studio VM's share. **CSV exports** for registrations, active students, attendance, payments and instructor payouts are on the dashboard.

## 10. Initial Kathak setup (already prepared)
After the Kathak batches are created, open each batch, type the regular monthly fees as **fee plans** (they vary by level), and check the launch offer dates.
`npm run db:kathak` creates:
- Program **Kathak** (batch registration), instructor **Shailaja Shah** (as a draft profile: add her photo and biography, then set her Active).
- **Kids Batch 1:** ages 6+, Wednesdays 7 to 8 PM. **Adults Batch 1:** Sundays 11 AM to 12 PM.
- Minimum 7 and maximum 10 students per batch, the **January Grand Launch Offer: $80 for four classes**, and the start date **to be confirmed**.
- The regular fee after the offer is left blank because it varies by level. Enter it on each batch (or use *Fees by level*) when you know it.
You can edit all of this afterwards under Batches.

## Release checklist (staging, then production)
- [ ] Existing studio rental booking still works: pick a time, see On hold, confirm in admin.
- [ ] A batch shows **Register now**; a coming-soon batch shows **Express interest**.
- [ ] Register a student: acknowledgement email arrives, studio notification arrives, nothing is charged.
- [ ] Confirm students up to the maximum: the batch closes itself, the next applicant gets the waiting list email.
- [ ] Cancel a confirmed student: the spot reopens (only if the batch was closed automatically).
- [ ] Two browsers register at the same moment for the last spot: only one is confirmable.
- [ ] Confirm the start date and create sessions: a studio rental at that time is refused, and the sessions appear in the schedule calendar.
- [ ] Record a payment and a refund: the balance, receipt and the monthly revenue report update.
- [ ] Send a batch email: each student gets their own separate email.
- [ ] Register a student: the page shows the Interac email, the amount (offer price) and the reference, and the registration appears as On hold.
- [ ] Press Verify payment and confirm: the student is emailed a confirmation and receipt, and the registration is Confirmed and Paid.
- [ ] Register until the batch is full, then register once more: the last applicant joins the waiting list. Let one hold expire (or press Release hold now): the first waiting student is offered the spot.
- [ ] Reach the minimum number of paid registrations: you receive the "ready to start" email.
- [ ] Bill a month: each confirmed student is charged the regular plan fee (not the offer price) and gets a payment request.
- [ ] Make a studio rental booking as before: its 24-hour hold, confirmation and calendar work exactly as they did.
- [ ] Look at the registration form and class list on a phone and on a desktop.
