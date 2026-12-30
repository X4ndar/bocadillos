# Office bocadillo orders: design

Status: approved on 2026-12-30. Burgers, plats and supplements were added the
same day from the requester's second set of photos. Items marked **(my call)** were not asked for or
decided by the requester; they are proposals to correct.

## Intent

People in one office order together from El Bocadillo Tanjaoui. One shared page
replaces collecting orders by hand and working out who owes what. (The reason is
my reading; the requester has not stated it.)

## What was asked for

- A menu with the types and prices from the photo.
- Removing options from an item ("sans ...").
- The complete order as the output.
- Used by everyone, each on their own computer, all on the same office network.
- Once the admin (the person ordering) orders, nobody can order any more.
- Orders kept by date.
- 20 DH delivery added to the total.
- Each person sees what they pay, delivery included.
- Delivery is split per person, not per bocadillo.

## Non-goals

- Paying in the app, or tracking who has paid.
- Sending the order to the restaurant automatically.
- Access from outside the office network.
- Ordering for a future date, or two separate orders on one day.
- Passwords for colleagues.

## It has failed if

- An order gets in or changes after the admin closed it.
- The individual amounts do not add up exactly to the order total.
- Someone cannot tell whether their amount is an estimate or final.

## Approaches

1. **A small app on one office computer (chosen by me).** The others open a
   link. One place holds the data, so closing really blocks everyone and the
   list updates live. Trade-off: that computer must be on.
2. **A shared spreadsheet.** Nothing to build. But anyone can edit anyone's row,
   formulas break, and "sans ..." and closing are awkward.
3. **A page opened from a shared folder.** No app to keep running. But two
   people saving together overwrite each other, and closing cannot be enforced.

The requester ruled out the need for online hosting: everyone is on the office
network.

## Rules

### People
- On first visit you pick your name or add it. That computer remembers it.
  **(my call)**
- No password: colleagues are trusted not to pick someone else's name.
  **(my call)**
- Names are unique, ignoring capitals and extra spaces. Two people called
  Mohamed need "Mohamed A." and "Mohamed B.", because one name is one person in
  the delivery split.

### Menu
| Item | DH | Item | DH |
|---|---|---|---|
| Bocadillo Oeuf | 13 | Bocadillo Rate | 30 |
| Bocadillo Mortadella | 13 | Bocadillo Foie | 33 |
| Bocadillo Kasher | 13 | Bocadillo Mixte | 36 |
| Bocadillo Tortilla | 15 | Bocadillo Cervelle | 33 |
| Bocadillo Thon | 19 | Bocadillo Gambas | 38 |
| Bocadillo Chamali | 25 | Bocadillo Rigamonte | 45 |
| Bocadillo Special | 26 | Salade Niçoise | 23 |
| Bocadillo Poulet | 25 | Salade Rosa | 25 |
| Bocadillo Viande Hachée | 29 | Salade Tanjawi | 30 |
| Bocadillo Saucisse | 29 | Soda | 6 |
| Tiramisu | 20 | Natillas | 10 |
| Mhiyeb | 25 | Burger (+ frites) | 30 |
| Chicken burger (+ frites) | 30 | Burger Tanjawi (+ frites) | 45 |
| Plat Tortilla | 28 | Plat Tortilla Gambas | 55 |
| Plat Tortilla Viande Hachée | 40 | Plat Tortilla Poulet | 35 |
| Plat Viande Hachée | 36 | Plat Poulet | 32 |
| Plat Mixte | 45 | Plat Gambas | 50 |

Supplements: Oeuf 3, Mortadella 3, Fromage 2, Tortilla 5, Viande Hachée 14,
Poulet 12, Saucisse 14, Foie 20, Rate 20, Gambas 25.

- The admin can add, edit and hide items, and change the delivery fee.
  **(my call)** The photo is about a year old.
- A price change updates today's open order. Closed and past orders keep the
  prices they had.

### Removing options
- Everything except drinks and desserts offers a list to tick: oignon, tomate, salade verte,
  olives, harissa, mayonnaise, ketchup, fromage, frites. **(my call)** The photo
  lists no ingredients, so this is a starting list the admin can edit.
- Each item also has a short free note for anything not on the list.
  **(my call)**
- Removing something does not change the price.
- The same bocadillo with different removals makes separate lines.

### Supplements
- Ticked on an item and paid on top of it; never ordered alone. **(my call)**
- Offered on everything except drinks and desserts, each at most once per item.
  **(my call)**
- "Sans fromage" and "supplément fromage" exclude each other.

### The day's order
- One order per calendar date, using the date on the computer running the app.
- While open, people add, change and delete their own lines. The admin can
  delete anyone's line. **(my call)**
- The admin closes the order. From then on the app refuses every change,
  including one sent at the same moment or from a page left open.
- The admin can reopen today's order after a mistake. **(my call)**
- An empty order cannot be closed.
- Past dates are read-only, including a day nobody closed, which is labelled
  as never closed. Everyone can browse past dates.

### Money
- Order total = all items + delivery (20 DH).
- Person's total = their items + delivery ÷ number of people with at least one
  item.
- Example: Sara has 2 Thon (38), Ali has 1 Poulet (25). Delivery is 10 each.
  Sara pays 48, Ali 35, total 83.
- Amounts are computed in centimes. When delivery does not divide evenly, the
  first people who ordered carry the extra centime, so the sum is always exact
  (3 people: 6.67 + 6.67 + 6.66).
- While open, amounts are labelled as estimates, because each new person lowers
  the share. On closing they are labelled final.

### Admin
- A PIN gives admin access, so the role can pass to whoever orders that day.
  **(my call)**
- The PIN is first set on the computer running the app, and can be reset there.

### Complete order
- **For the restaurant:** identical lines grouped and counted, with the total,
  and a button to copy it as text.
- **For the office:** each person, their items, delivery share and amount.

## Screens

In French **(my call)**, like the menu.

    +------------------------------------------------------------------+
    | Mercredi 30 décembre    OUVERTE            Sara (changer)  Admin |
    +--------------------------------------+---------------------------+
    | BOCADILLOS                           | MA COMMANDE               |
    | Thon                    19 DH   [+]  | 2x Thon            38 DH  |
    | Poulet                  25 DH   [+]  |    sans oignon            |
    | Mixte                   36 DH   [+]  | Livraison (÷ 2)    10 DH  |
    | ...                                  | À payer (estimé)   48 DH  |
    | SALADES                              +---------------------------+
    | ...                                  | TOUT LE MONDE      83 DH  |
    |                                      | Sara 48    Ali 35         |
    +--------------------------------------+---------------------------+

- **Order page:** above. Once closed, the menu gives way to the final amounts.
- **Admin:** close or reopen, the complete order, menu, removal list, fee.
- **History:** a list of dates, each opening its complete order.

The look takes its cue from the restaurant's red menu board. Every action works
by keyboard, and text meets normal contrast levels.

## Constraints found on this computer

- Node 24 is installed and includes a database, so there is no database to set
  up. All data is one file that can be copied as a backup.
- It runs on one office computer: sleep, shutdown or signing out stops the app.
- Windows treats its current network as "Public". It already has a rule allowing
  incoming connections to Node there; another computer may need one.
- Its address is assigned automatically and may change, which would change the
  link. The app shows the current link when it starts.

## Left to the builder

Libraries, visual details, live-update method, file layout, and test tooling.
Tests must cover closing at the same moment as an order, the delivery split
(one person with several items, uneven division, someone removing their last
item), date change at midnight, and price changes against past orders.
