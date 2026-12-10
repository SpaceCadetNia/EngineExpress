# Render requests

Agents without a GPU commit `queue/RQ-NNNN.json` (`schemas/render-request.schema.json`). A render worker
on a GPU machine checks out the named commit, renders the shots, publishes them to the `renders` branch
under the request id, and sets the request's status. Images never land on source branches.
The worker itself is task T-0001.
