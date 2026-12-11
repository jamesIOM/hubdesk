# HubDesk

HubDesk is a desk booking app I plan to build with Grok Build for the six desk pods at [HUB1812](https://hub1812.co.uk). It's my first project for the Grok for Builders programme, and I'm applying as a Builder or Creator.

I'm not a coder. I'm based in the Isle of Man and work in commercial property and facilities. My pension scheme owns The Bone Mill, a Grade II listed mill in Charfield, South Gloucestershire. I let offices there and run HUB1812, a coworking and flexible workspace on the third floor. I already run a team of Grok Bots that does real work for the building. This repo is where I start building software with Grok too.

**Status:** not built yet. Everything under Roadmap is a plan.

## About the desks

From [hub1812.co.uk](https://hub1812.co.uk/workspaces):

- HUB1812 offers flexi desks, dedicated desks and private offices. The six desk pods (the website calls them "desk booths") are all the desks available to start with. Each one can go to a flexi or a dedicated desk licence.
- Every flexi desk has an ergonomic chair, a monitor and high-speed internet.
- With a Flexi Desk, members book the days that suit them each month, from two days a week.
- A new customer's first Flexi Desk day is free, booked in advance and subject to availability.
- HUB1812 is open 8am to 6pm, seven days a week. Members have their own secure access.

## Roadmap: what I'll build with Grok Build

- Design notes: [docs/design.md](docs/design.md) and [docs/rules.md](docs/rules.md)
- Prototype: [prototype/](prototype/)
- **Availability:** members see which of the six desk pods are free on a chosen day.
- **Booking a day:** members book a pod for a day, and can cancel or move the booking.
- **My view:** one screen showing me who has booked which pod, and when.
- **Licence rules:**
  - No double bookings.
  - A dedicated desk licence takes priority. Its pod is closed to flexi bookings for the whole licence term, and for about a month after it ends in case the licence is renewed.
  - Flexi members can only book while their licence is current, and only up to their weekly quota of days. That can be booked ahead for the length of the licence, for example three months.
  - Flexi members can provisionally book extra days beyond their quota for the current and the next month, as long as their licence stays live.
- **Later:** possibly link bookings to door access, and add the members' meeting room.
- **A generic version:** the same engine (a fixed set of spaces, licences with quotas, priority holds) could work for other small venues. One example is the reformer pilates studio upstairs in the same building, which also has six stations and could use it in place of its current booking system.

## Background: my Grok Bot team

Before HubDesk, I built a team of Grok Bots that handles day-to-day work for The Bone Mill and HUB1812. TopBot coordinates the others and passes each job to the bot that owns it.

```mermaid
flowchart TD
  James([Me]) <--> TopBot[TopBot: coordinates, morning brief]
  TopBot --> ChattaBot[ChattaBot: email, Slack, building issues]
  TopBot --> RevBot[RevBot: invoicing, finance, revenue]
  TopBot --> GrowBot[GrowBot: HUB1812 sales and marketing]
  TopBot --> AuditBot[AuditBot: audits tenants' online setup]
  TopBot --> JammerBot[JammerBot: my digital twin]
  TopBot --> TradaBot[TradaBot: trading]
```

- **TopBot:** my main bot. It coordinates the others and sends me a morning brief on weekdays at about 9am covering my calendar, email, Slack and anything the other bots raised.
- **ChattaBot:** email and Slack housekeeping, and all building and property issues, which it tracks in a maintenance log.
- **RevBot:** invoicing, finance and revenue. It prepares invoices and chases overdue ones through HubSpot, and checks invoicing every week.
- **GrowBot:** HUB1812 sales and marketing up to signing. It checks for new workspace enquiries every weekday morning.
- **AuditBot:** audits tenants' and members' online setup, with a view to offering them a managed website, booking and outreach service.
- **JammerBot:** my digital twin. It prepares for webinars and events I can't attend and writes up the points that matter to me.
- **TradaBot:** my personal trading.

## How I've set the team up

- **A brief for each bot.** Each bot has a written brief saying what it owns, what it doesn't, and how I like things done. Shared rules apply to all of them. After a bigger task, a bot adds one lesson line to its own brief.
- **Handoff files between bots.** When one bot passes work to another, it writes the details to a dated handoff file and sends only a one-line pointer. The receiver reads the file and records that it picked it up. For example, when a new workspace enquiry comes in, the coordinating bot hands it to the sales bot this way.
- **Scheduled routines.** Weekday morning inbox housekeeping, a weekday enquiry watch, the 9am morning brief, and a weekly invoicing check that flags only invoices that are new, changed or newly overdue.
- **Nothing changes or goes out without my yes.** The bots draft, and I approve. Another bot's approval never counts as mine.
- **A change log with undo steps.** Every approved change is logged with the reason, my own words where relevant, and how to undo it.
- **Usage trials.** I trial changes to how the bots work for a week or two before deciding. For example, I trialled having the morning brief reuse the other bots' morning results instead of re-reading everything. After the review I kept it, with one small tweak.

## Links

- HUB1812: https://hub1812.co.uk
- Grok for Builders: https://grok.com/builders
