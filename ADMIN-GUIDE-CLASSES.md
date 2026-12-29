# Studio VM: Classes, batches and students. Admin guide

Everything below is done in the admin panel. No developer is needed for day-to-day work.

## Before the first release (once)
1. **Back up the database.** In MongoDB Atlas: Clusters, Backup, Take snapshot now (or `mongodump`). The release only **adds** new collections and fields. Nothing existing is changed or removed.
2. **Try it on staging first.** Point a copy of the site at a copy of the database (a restored snapshot) and run through the checklist at the bottom of this guide.
3. Deploy. The new collections are created automatically.
4. Optional: run `npm run db:kathak` once to create the Kathak program and its Kids and Adults batches (details below). You can also create them by hand with this guide.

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
- **Start date:** leave it empty while it is to be confirmed. The website then says "To be confirmed by email".
- **Fees:** regular fee, charged per month, session or package; optionally fees by level, one per line (`Beginner | 60 | month`).
- **Introductory offer:** name, price, classes included, start and end date. **When the end date passes, new registrations automatically pay the regular fee. People who already registered keep the price they signed up at.**
- **Trial class:** free or paid, adds a Book a trial button.
- **Status:** Draft, Coming soon, Registrations open, Batch full, Waitlist only, Paused, Archived.
- **Duplicate batch** makes a draft copy to adjust.

### What happens as people register
- A new registration is **Pending** and you decide. Nothing is paid yet.
- When the number of **Confirmed** students reaches the maximum, the batch closes by itself (status Batch full) and new applicants join the **waiting list**.
- If someone cancels, the spot reopens by itself, but only if the system closed the batch. A batch you closed yourself stays closed.
- **No new batch is ever created automatically.** When you approve a new batch, press **Announce to waitlist and interested** to tell them.
- Two people can never take the last spot together: confirmations are checked one at a time.

## 4. Registrations and students
- **Registrations:** every person who registered, joined a waiting list or expressed interest. Filter by Pending, Confirmed, Paid, Unpaid, Waitlisted, Cancelled. Registration status and payment status are separate.
- Open a registration to **Confirm**, **Move to waiting list**, **Cancel**, **Transfer to another batch**, add discounts or credits, set a custom price (0 = complimentary place), add internal notes, or mark the student inactive.
- **Add a student manually** (phone or walk-in) from the Registrations page or a batch page.
- The same student cannot be registered twice for the same batch. One parent can register several children, and one student can join several programs.
- **Students** shows each student with their programs, payments and balance. Only signed-in admins can see this.

## 5. Start date, schedule and attendance
On a batch page:
1. **Confirm start date:** enter the first class date and how many classes to create (for example 4 for the launch offer), add holiday dates to skip, and tick *Email registered students*. This creates the weekly sessions and sends the start-date email.
2. Sessions are checked against **studio rentals, other classes and the instructor's other classes**. Clashes are skipped and listed.
3. A batch with no confirmed start date and no sessions **does not block studio rentals.** Creating sessions is what reserves the studio.
4. Under **Class sessions and attendance** open a date to: mark **attendance**, **reschedule**, **cancel** (with a reason, emailing students), or set a **substitute instructor**. Use **Add a makeup class** for extra sessions.

## 6. Payments and receipts
On a registration page:
- **Email payment request** sends the amount and the Interac details. Use this after you confirm the place and start date.
- **Record a payment or refund** (Interac or other): amount, date, note. Partial payments are fine. Tick *Email a receipt* to send it. Each payment has a printable receipt (use the browser's Print to save as PDF).
- **Send reminder** emails the balance due.
- Student fees include tax only if tax is turned on in Website settings.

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
- [ ] Look at the registration form and class list on a phone and on a desktop.
