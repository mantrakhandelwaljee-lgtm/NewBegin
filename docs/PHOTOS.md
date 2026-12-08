<!-- coderabbit-ai-generated:v1 -->

# Trip photos

- **Route:** Add or edit a stop, choose a place photo, and add notes describing the place. The image appears in the itinerary and beside the stop in Map view. Hover, keyboard focus, or tap a pin to see the larger image and notes. The demo uses original illustrations for its five stops; an upload replaces the illustration for that stop.
- **Expenses:** Add a receipt image when creating or editing an expense. Receipts remain viewable after the trip closes and are also linked from Settle. Replace or remove an image using the same edit form.

Each stop or expense can have one JPEG, PNG, or WebP image. The browser resizes files up to 15 MB; the server validates and saves a bounded JPEG without source metadata. Private images are served to signed-in trip members only and are fetched separately from polling updates.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:4bd2cf950bf9c3decb7b981b1ed65400949c4554216ec4cc310315aca636922b -->

**Deployment:** Run `npm run db:push` with the database-owner connection before enabling uploads. Existing trips can still open while the migration is pending. The app checks again on upload, so no restart is required after the nullable photo columns have been added. No external image storage or credentials are needed.

<!-- /coderabbit-ai-generated:v1 -->
