import { Text, View } from 'react-native';
import { IconLabel } from './IconLabel';
import { FREE_TRIPS, PLUS, PRO } from '../lib/pricing';

/**
 * The three plans side by side: the home page's one place for price, the
 * same block the blog shows (build-site.js PRICING_HTML), from the same
 * numbers (src/pricing.json).
 *
 * Before this the home page fed prices in piecemeal: a watermark sentence
 * inside a feature card, a "Plus is $3" line under the features, a Pro
 * price in the sitter section. A visitor met trips, Plus, Pro and the
 * watermark before seeing what the product does. Now the features talk
 * about value and price waits here, once, with "trip" defined under it.
 */
const PLANS: { name: string; price: string; points: string[]; featured?: boolean }[] = [
  {
    name: 'Free',
    price: '$0, for good',
    points: [
      'Unlimited pets and care guides',
      'Share links and PDFs, no sitter account needed',
      `Live checklist, check-ins and photos on ${FREE_TRIPS} trips a year`,
    ],
  },
  {
    name: 'Plus',
    price: `$${PLUS.month} a month or $${PLUS.year} a year`,
    points: [
      'Everything in Free, for the whole household',
      'Live sitter features on every trip',
      'Unlimited fridge cheat sheets, no watermark',
    ],
    featured: true,
  },
  {
    name: 'Pro, for sitters',
    price: `First month free, then $${PRO.month} a month`,
    points: [
      'Every client household in one list',
      'Bring in your own clients',
      'Sitters invited by a family never pay',
    ],
  },
];

export function PricingPlans({ wide }: { wide: boolean }) {
  return (
    <View>
      <View style={wide ? { flexDirection: 'row', gap: 16, alignItems: 'stretch' } : { gap: 16 }}>
        {PLANS.map((plan) => (
          <View
            key={plan.name}
            style={[
              wide ? { flex: 1 } : null,
              { borderRadius: 16, padding: 18, borderWidth: plan.featured ? 2 : 1 },
            ]}
            className={plan.featured ? 'bg-white border-secondary-600' : 'bg-cream-50 border-cream-300'}
          >
            <Text accessibilityRole="header" aria-level={3} className="text-xl font-bold text-secondary-600">
              {plan.name}
            </Text>
            <Text className="text-primary-600 font-semibold text-base mb-3">{plan.price}</Text>
            {plan.points.map((point) => (
              <IconLabel key={point} icon="check" size={18} className="text-brown-700 leading-6" wrapClassName="mb-1">
                {point}
              </IconLabel>
            ))}
          </View>
        ))}
      </View>
      <Text className="text-brown-700 text-center mt-4 leading-6">
        A trip is one guide you ask a sitter to take. Share links and PDFs never count.
      </Text>
    </View>
  );
}
