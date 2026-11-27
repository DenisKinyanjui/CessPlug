# CessPlug Client Frontend - Chama Integration Guide

## Summary of Changes

This document outlines all frontend changes needed to integrate chama support and remove pickup station logic.

---

## Files Created

### 1. `src/services/chamaApi.ts`
✅ **Status**: Created
- Service layer for chama API calls
- Functions: getMyChamas(), getChamaById(), checkChamaEligibility(), getChamaRedemptionHistory()

### 2. `src/store/slices/chamaSlice.ts`
✅ **Status**: Created
- Redux state management for chama groups
- Actions: setMyChamas, setSelectedChama, setEligibility, clearChama, etc.
- Stores user's chama groups, eligibility status, loading state

### 3. `src/store/slices/wishlistSlice.ts`
✅ **Status**: Created
- Redux state management for product wishlist
- Actions: addToWishlist, removeFromWishlist, clearWishlist, loadWishlist
- Allows users to save products for later redemption

### 4. `src/pages/MyChamas.tsx`
✅ **Status**: Created
- New page listing all user's chama groups
- Shows group status, current week, members, eligibility
- Cards with navigation to group details
- Error handling and empty state

### 5. `src/pages/ChamaDetail.tsx`
✅ **Status**: Created
- Detailed view of a single chama group
- Displays member list with turn indicators
- Shows eligibility status and max redemption amount
- Statistics: current week, turn position, contribution amount
- Button to browse products for redemption

---

## Files to Modify

### 1. `src/store/store.ts`
**Status**: ✅ Updated
**Changes**: Registered chamaReducer and wishlistReducer
```typescript
import chamaReducer from './slices/chamaSlice';
import wishlistReducer from './slices/wishlistSlice';

export const store = configureStore({
  reducer: {
    cart: cartReducer,
    auth: authReducer,
    products: productReducer,
    chama: chamaReducer,        // NEW
    wishlist: wishlistReducer,  // NEW
  },
});
```

### 2. `src/pages/Checkout.tsx`
**Status**: Needs Modification
**Changes Required**:
1. Remove PickupStationSelector import
2. Remove selectedPickupStation state
3. Remove pickupLocation state
4. Remove handlePickupStationSelect function
5. Change deliveryMethod type: "pickup_station" → "home_delivery" only
6. Add chamaId state (for chama redemption)
7. Add useChamaCredit boolean state
8. Remove all pickup station UI rendering
9. Add chama payment option section (read-only display)
10. Update form validation to only check home delivery
11. Update order submission to include chama fields if applicable
12. Add eligibility check before allowing chama redemption checkout

**Key Points**:
- Keep home_delivery logic as-is
- Pickup station field should no longer appear
- Chama payment method should be read-only (cannot edit amount)
- Only show chama option if user is eligible
- Show tooltip/message if user not eligible

### 3. `src/pages/ProductDetail.tsx`
**Status**: Needs Modification
**Changes Required**:
1. Add "Redeem with Chama" button next to "Add to Cart"
2. Button enabled only if user is eligible for chama
3. Show tooltip on disabled state explaining ineligibility
4. Clicking button should:
   - Store product in cart
   - Set useChamaCredit flag in order
   - Route to checkout with chama selected
5. Add hook to check chama eligibility on component load
6. Add wishlist heart button to save products
7. Styling: Match existing Add to Cart button style

### 4. `src/components/Layout/Navbar.tsx` (or similar)
**Status**: Needs Modification
**Changes Required**:
1. Add "My Chamas" navigation link (for authenticated users only)
2. Place in user profile dropdown or main nav menu
3. Only visible when user is logged in
4. Link to `/chamas` page

### 5. `src/pages/Profile.tsx` (if it exists)
**Status**: Needs Modification (Optional)
**Changes Required**:
1. Add "My Chama Groups" section
2. Show list of user's active chama groups
3. Link to MyChamas page
4. Display current eligibility status
5. Show quick stats (current week, turn position)

---

## Components to Create/Modify

### New Components

**`src/components/Chama/ChamaPaymentOption.tsx`** (Optional, for organization)
- Read-only display of chama payment details
- Shows group name, max amount, contribution
- Cannot be edited by user

**`src/components/Products/WishlistButton.tsx`** (Optional)
- Heart icon to add/remove from wishlist
- Toggle state based on Redux
- Tooltip showing wishlist status

### Modified Components

**`src/components/checkout/PaymentMethodSelector.tsx`**
- Add "Chama Credit" option
- Only show if user is eligible
- When selected, lock amount to maxRedemptionAmount
- Show tooltip if not eligible

**`src/components/checkout/DeliveryDetailsForm.tsx`**
- Remove all pickup station fields
- Keep only home delivery address form
- Simplify to single delivery method

---

## Redux State Changes

### New Slices

**chamaSlice**:
```typescript
type ChamaState = {
  myChamas: ChamaGroup[];
  selectedChama: ChamaGroup | null;
  eligibility: ChamaEligibility | null;
  loading: boolean;
  error: string | null;
}
```

**wishlistSlice**:
```typescript
type WishlistState = {
  items: WishlistItem[];
}
```

### Removed State
- Remove any pickupStation-related state from existing slices
- No longer needed: agent assignment, pickup location tracking

---

## API Integrations

### New API Calls (chamaApi.ts)
- ✅ getMyChamas()
- ✅ getChamaById(id)
- ✅ checkChamaEligibility(chamaId)
- ✅ getChamaRedemptionHistory(chamaId)

### API Calls to Remove References
- pickupStationApi functions - Remove all imports/usage
- pickupStationApi.ts - Can be deleted after cleanup
- Search for: `pickupStationApi`, `PickupStation`, `pickup_station`

### Modified API Calls
**orderApi.placeOrder()**:
- Now accepts optional `chamaGroupId` and `useChamaCredit` fields
- Backend will validate eligibility
- Order marked with paymentMethod='CHAMA' if applicable

---

## Routing Updates

### New Routes to Add
```typescript
// In App.tsx or Router configuration
{
  path: '/chamas',
  element: <RequireAuth><MyChamas /></RequireAuth>
}
{
  path: '/chama/:id',
  element: <RequireAuth><ChamaDetail /></RequireAuth>
}
```

### No Routes to Remove
- All existing routes preserved
- Checkout flow unchanged

---

## TypeScript Types Updates

### New Types

Create `src/types/Chama.ts`:
```typescript
export interface ChamaGroup {
  _id: string;
  name: string;
  status: 'draft' | 'active' | 'completed' | 'paused';
  weeklyContribution: number;
  currentWeek: number;
  currentTurnPosition: number;
  members: ChamaMember[];
  userPosition?: number;
  joinedAt?: string;
  description?: string;
}

export interface ChamaMember {
  userId: string | { _id: string; name: string; email: string };
  position: number;
  joinedAt: Date;
  contributionStatus?: string;
}

export interface ChamaEligibility {
  eligible: boolean;
  reason: string;
  maxRedemptionAmount?: number;
  userPosition?: number;
  group?: ChamaGroup;
}

export interface WishlistItem {
  _id: string;
  name: string;
  price: number;
  image: string;
  stock: number;
}
```

---

## UI/UX Guidelines

### Chama Integration Points

**1. Product Detail Page**
- Two buttons: "Add to Cart" + "Redeem with Chama" (if eligible)
- Wishlist heart icon
- Tooltip on disabled redeem button: "You are not eligible to redeem. {reason}"

**2. Checkout Page**
- Payment method selector: Show "Chama Credit" option if eligible
- When chama selected: Show read-only display of:
  - Group name
  - Max amount available
  - Current week and turn
- Remove all pickup station fields
- Keep only home delivery address form

**3. Navigation**
- Add "My Chamas" link (authenticated users only)
- Can be in profile dropdown or main menu
- Icon: Gift or Users icon

**4. My Chamas Page**
- Grid of chama group cards
- Color-coded status badges
- Click to view details
- Show current turn indicator
- Display empty state if no groups

**5. Chama Detail Page**
- Header with group name
- Eligibility alert (green if eligible, yellow if not)
- Statistics grid (week, turn, contribution, members)
- Members table with turn indicators
- Button to browse products (if eligible)

---

## Data Flow

### Chama Redemption Flow
```
1. User on Product Detail → Sees "Redeem with Chama" button
2. Clicks button → Checks eligibility via chamaApi
3. If eligible:
   - Routes to checkout
   - Sets useChamaCredit=true
   - Shows chama credit info
4. User confirms order
5. Backend validates eligibility again
6. Order created with paymentMethod='CHAMA'
7. Redemption logged on backend
```

### Wishlist Flow
```
1. User clicks wishlist heart on product
2. Product added to Redux wishlist state
3. When it's user's chama week:
   - Show wishlist products with "Redeem" buttons
   - Allow one-click redemption
4. When not user's week:
   - Wishlist is view-only
   - "Not your week" message on redeem button
```

---

## Testing Checklist

- [ ] MyChamas page loads user's groups correctly
- [ ] ChamaDetail page shows group members and stats
- [ ] Eligible user can see "Redeem with Chama" button
- [ ] Ineligible user sees disabled button with tooltip
- [ ] Checkout page removes all pickup station fields
- [ ] Chama payment option only shows if eligible
- [ ] Order submission includes chamaGroupId if redeemed
- [ ] Navigation updated with "My Chamas" link
- [ ] Wishlist state persists correctly
- [ ] Eligibility check prevents ineligible redemption
- [ ] No pickup station references remain in code
- [ ] All existing checkout flows still work
- [ ] TypeScript compilation passes
- [ ] No console errors

---

## Migration Steps

### Phase 1: Setup (Done)
- [x] Create chamaApi.ts
- [x] Create chamaSlice.ts
- [x] Create wishlistSlice.ts
- [x] Update store.ts
- [x] Create MyChamas.tsx
- [x] Create ChamaDetail.tsx

### Phase 2: Integration (In Progress)
- [ ] Update Checkout.tsx
- [ ] Update ProductDetail.tsx
- [ ] Update Navigation
- [ ] Create Chama types

### Phase 3: Cleanup
- [ ] Remove PickupStationSelector imports
- [ ] Remove pickupStationApi references
- [ ] Remove pickup-related types
- [ ] Update Order type to include chama fields
- [ ] Test all flows

### Phase 4: Verification
- [ ] Full end-to-end test
- [ ] TypeScript check
- [ ] ESLint check
- [ ] Cross-browser test
- [ ] Performance check

---

## Backward Compatibility

✅ **All changes are additive**:
- Existing cart flow unchanged
- Existing order flow preserved
- Existing payment methods work
- Pickup removal is complete (no partial support)
- Chama is optional add-on

---

## File Summary

### Created (5 files)
- src/services/chamaApi.ts
- src/store/slices/chamaSlice.ts
- src/store/slices/wishlistSlice.ts
- src/pages/MyChamas.tsx
- src/pages/ChamaDetail.tsx

### Modified (2 files)
- src/store/store.ts ✅
- src/pages/Checkout.tsx (pending)

### To Modify (3 files)
- src/pages/ProductDetail.tsx
- src/components/Layout/Navbar.tsx (or header)
- src/components/checkout/PaymentMethodSelector.tsx

### To Remove/Clean
- Remove pickupStationApi imports
- Remove PickupStationSelector component usage
- Remove pickup station types

---

## Common Issues & Solutions

**Issue**: Chama button not appearing on product
- Check user eligibility is loaded
- Verify chamaApi.checkChamaEligibility() is called
- Check Redux selector for eligibility state

**Issue**: Checkout shows pickup fields
- Search for PickupStationSelector in Checkout.tsx
- Remove all pickup-related JSX
- Verify deliveryMethod type is corrected

**Issue**: My Chamas page blank
- Check user is authenticated
- Verify chamaApi.getMyChamas() returns data
- Check Redux state is initialized
- Check browser console for errors

**Issue**: Chama payment not processing
- Verify chamaGroupId is passed to placeOrder()
- Check useChamaCredit flag is true
- Backend validates eligibility
- Check order response includes redemption

---

**Status**: Documentation Complete
**Last Updated**: January 23, 2026
**Target**: Production Ready
