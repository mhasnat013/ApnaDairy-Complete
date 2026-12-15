import { Link, useOutletContext } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import PageHeader from '../components/PageHeader'
import Icon from '../components/Icon'

// answers to the questions each kind of account asks most, in the order they come up
const FAQ = {
  milk_center: [
    ['How do I record milk from a farmer?', 'Open Record milk, pick the farmer and type the litres. Dip the probes and run the one-minute device test. The AI checks the milk with two models: Model 1 gives the freshness score, the shelf life in your chiller and the chance of spoiling in 12 hours; Model 2 gives the chance that water was added and about how much. Then it gives one decision with the reason: Accept (bought as Premium), Accept but process soon (bought as Fresh or Standard), Hold (test again or return it), Take a new reading, or Reject. Show the result and the suggested price to the farmer: if they accept, the milk goes into your stock; if they refuse, nothing is bought.'],
    ['Why can I not record milk right now?', 'Recording pauses when your ApnaDairy bill is overdue, or when your IoT device is not active yet. The device switches on once its bill is paid. Check the Billing page.'],
    ['How is the farmer’s price worked out?', 'ApnaDairy sets a market rate for each city. The AI adjusts it for the quality of each sample. You cannot offer less than the minimum farmer share the platform sets.'],
    ['How do I sell milk on the app?', 'Go to My shop and create a listing. You can list up to the fresh milk you have in stock, at up to the highest markup the platform allows. Customers order between the smallest and largest order size ApnaDairy sets.'],
    ['How do I give a discount on leftover milk?', 'Milk sells for 2 days from collection. On day 2, open My shop, press Edit on the listing and set a discount. No new test is needed. After 2 days the milk is discarded from stock and the listing ends, so it is never sold old. The AI shelf life shown for each batch is a prediction at the temperature it was tested; if it passes first, the milk can still be sold until its 2 days are up, so sell it first.'],
    ['What is dynamic pricing?', 'When you create or edit a milk listing, choose Free discount (you set any discount yourself) or Dynamic pricing. With dynamic pricing the price drops by itself, counted from when the oldest milk on the listing was tested: full price for the first 4 hours, 10% off until 12 hours, 20% off until 24 hours, 30% off (for yogurt or cooking) until the last 6 hours, then 40% off until it expires at 48 hours. The tested grade stays the same; customers see the stage and when the next drop comes. You can switch between the two at any time.'],
    ['How much can I bid on a bulk request?', 'Up to the milk you will really have at the grade the buyer asked for: milk of that grade still fresh on the delivery day, plus your usual share of that grade from what you collect by then, minus what you have already promised. If you have less than the buyer needs, bid what you have. The buyer can combine bids.'],
    ['How do I send a bulk order?', 'On Bulk orders press Pack. No new test is needed: the milk goes out of your tested stock, of the grade you offered or better, and the buyer sees its grade and test time. Then press Assign driver, pick one of your drivers and send them the link on WhatsApp. The driver taps Picked up, Arrived, and enters the buyer’s 4-digit code. If the buyer collects it, they give you the code at your shop instead.'],
    ['How do I add my drivers?', 'Open Drivers and press Add driver: name, mobile number and vehicle. Drivers need no account. Each delivery sends them a private link that shows where to go and lets them mark each step. If a driver has no smartphone, open Track on the order and tap the steps yourself.'],
    ['What if a delivery fails?', 'The driver (or you) marks Could not deliver and picks a reason. You and the buyer are told. Then send it again with a driver, or cancel the order. Milk that already left your stock is not put back.'],
    ['How do I pay my ApnaDairy bill?', 'Pay by JazzCash, EasyPaisa or bank transfer, then enter the transaction ID on the Billing page. ApnaDairy checks it and marks the bill paid. Sellers with high monthly sales get a discount on the next month’s fee.'],
    ['How do I pay a farmer?', 'Open the farmer and press Pay. Choose cash or a mobile wallet. The farmer confirms in their app. If they say they were not paid, ApnaDairy looks into it.'],
    ['A buyer complained about my order. What now?', 'It shows on Support under About your orders, and in the bell. Reply there. You and ApnaDairy also see the IoT tests of the milk you had in the 2 days before that order, so you can show it passed. Only the buyer or ApnaDairy can mark it resolved.'],
  ],
  byproduct: [
    ['How do I add a product?', 'Go to Products and press Add product. Give the name, unit, price and how much you have, and the dates it was made and is best before. Expired stock is not sold.'],
    ['How do customers order?', 'Your products show in the ApnaDairy app under your shop. Orders appear on Shop orders. Move each order along, and the customer gives you a code when it arrives.'],
    ['How much can I bid on a bulk request?', 'Up to what you have in stock, plus what you will make by the delivery date. Say how much you will make so the buyer knows. The buyer can combine bids from several sellers.'],
    ['What do I pay ApnaDairy?', 'One monthly platform fee. Your sales are yours. Sellers with high monthly sales get a discount on the next month’s fee.'],
    ['How do I send a bulk order?', 'On Bulk orders press Pack, which takes it out of your stock. Then press Assign driver and send your driver the link on WhatsApp, or, if the buyer collects it, they give you their 4-digit code at your shop. Add your drivers on the Drivers page.'],
    ['How do I pay my bill?', 'Pay by JazzCash, EasyPaisa or bank transfer, then enter the transaction ID on the Billing page. ApnaDairy checks it and marks the bill paid.'],
  ],
  business: [
    ['How do I buy in bulk?', 'Post a requirement: what you need, how much, the delivery date and when bidding closes. Verified sellers bid in the open and you can see every offer.'],
    ['Can I take offers from more than one seller?', 'Yes. Accept bids one by one until your quantity is covered. You cannot accept more than you asked for.'],
    ['How do I track my order?', 'Open Bulk orders and press Track order. You see each step with its time: packed, driver assigned (with name, phone and vehicle), out for delivery, arrived and delivered. You also get a bell alert at each step.'],
    ['Can I collect the order myself?', 'Yes. When you post a requirement, choose I’ll collect it. Sellers see this before they bid. When it is ready you get an alert with the shop’s address, and you give your 4-digit code there.'],
    ['How do I confirm a delivery?', 'Each order has a 4-digit delivery code. Give it to the driver only after you have checked the order. You can also press Received yourself.'],
    ['How is milk quality checked?', 'You pick a grade: Standard, Fresh or Premium. Every can a center buys is tested on its IoT device and graded by the AI: Accept is Premium, and Accept but process soon is Fresh or Standard. A center may offer a lower grade at a lower price, which is always shown clearly. Bulk milk goes out of the center’s tested stock of the grade offered or better, and you see its grade, test time and freshness on the order.'],
    ['How do I pay?', 'You pay the seller directly. ApnaDairy takes no cut from your orders.'],
    ['What if a seller cancels?', 'Your requirement opens again for bids for up to 12 hours, so other sellers can step in. Cancellations show on that seller’s track record.'],
    ['How do I complain about an order?', 'Go to Support and press New ticket. Pick the order, say what happened and add up to 3 photos of the milk, the packing or the receipt. The seller can reply, and ApnaDairy checks the IoT milk tests of that order. Once it is sorted, mark it resolved and rate the help.'],
  ],
}

export default function Help() {
  const { profile } = useAuth()
  const { center, openAssistant } = useOutletContext() ?? {}
  const kind = profile.role === 'business' ? 'business' : center?.type === 'byproduct' ? 'byproduct' : 'milk_center'
  return (
    <>
      <PageHeader title="Help" description="Answers to the questions people ask most about using ApnaDairy." />
      <div className="grid max-w-3xl gap-3">
        {FAQ[kind].map(([q, a]) => (
          <details key={q} className="panel group p-0 open:shadow-[0_18px_40px_-28px_rgb(23_58_40/.45)]">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-[15.5px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
              {q}
              <Icon name="plus" size={18} className="shrink-0 text-forest transition-transform group-open:rotate-45" />
            </summary>
            <p className="px-5 pb-5 text-[14.5px] leading-relaxed text-muted">{a}</p>
          </details>
        ))}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-4 rounded-[20px] bg-forest-deep px-5 py-5 text-cream">
          <div>
            <p className="display text-[19px]">Still stuck?</p>
            <p className="mt-0.5 max-w-[46ch] text-[14px] text-cream/75">Ask the assistant for a quick answer. For a problem with an order, a payment or your bill, open a ticket and ApnaDairy will reply on the Support page.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {openAssistant && <button type="button" onClick={openAssistant} className="btn-haldi"><Icon name="chat" size={16} /> Ask the assistant</button>}
            <Link to={`${profile.role === 'business' ? '/business' : '/manager'}/support?new=1`} className="btn-on-dark">Contact support</Link>
          </div>
        </div>
      </div>
    </>
  )
}
