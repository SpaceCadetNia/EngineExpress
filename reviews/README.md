# Reviews

`reviews/<subject-id>/<version>/`
- `request.json`: what to review, which rubric, and the evidence (`schemas/review-request.schema.json`)
- `review-<reviewer-id>.json`: one per reviewer (`schemas/review.schema.json`)

Images are not stored here. Evidence points to a render request id; the images live on the `renders`
branch under that id. Reviewers judge outputs, not code, and never review their own work.
