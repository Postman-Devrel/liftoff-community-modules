**AUTHOR:** Hemanth (@Redeye04)
**OUTCOME:** A collection that creates, reads and updates a user with fresh dynamic test data on every run.

# Dynamic Variables: Generate and Reuse Test Data

Generate fresh test data on every request with dynamic variables like `{{$randomEmail}}` and `{{$guid}}`, then capture and reuse those values in a create, read and update workflow. You'll send every request to [Postman Echo](https://postman-echo.com).

### What you'll need

1. **A Postman account.** [Sign up free](https://www.postman.com/postman-account/) if you don't have one.
2. **The Postman desktop app.** [Download Postman](https://www.postman.com/downloads/) if you don't have it.
3. **A Postman API key.** LiftOff uses it to check your work. [Generate one here](https://go.postman.co/settings/me/api-keys).

## Part 1: Meet Dynamic Variables

Set up a workspace and a collection, then send your first request with dynamic variables.

### Step 1: Create a Workspace

A dedicated workspace keeps the collection, requests and variables for this module in one place, separate from your other work.

1. Open the **Postman desktop app**.
2. Click **Workspaces** in the top navigation → **Create**.
3. In **Workspace name**, enter your name followed by the module name, e.g. *Alex - Dynamic Variables*:

```text-editable
[your name] - Dynamic Variables
```

4. For **Who can access**, choose **Only you and invited people**. **Internal** is already selected.
5. Leave the template on **Blank workspace**, then click **Create Workspace**.

**Validation:** A workspace named "<name> - Dynamic Variables" exists and was created by the current user.

### Step 2: Create a Collection

A collection groups related requests, so they can share variables and run together. You'll do both later in this module.

1. In the left sidebar, click **Collections** → **+**.
2. Name the collection **User Lifecycle**.

An empty **User Lifecycle** collection appears in the sidebar.

**Validation:** A collection named "User Lifecycle" exists in the "Dynamic Variables" workspace.

### Step 3: Send Your First Dynamic Variable

Dynamic variables are built-in placeholders that start with `$`. Postman replaces each one with a new value **every time you send a request**, and you don't define them anywhere. They use the [Faker](https://github.com/faker-js/faker) library to produce realistic names, emails, UUIDs, dates and more. See the full [dynamic variables list](https://learning.postman.com/docs/tests-and-scripts/write-scripts/variables-list/) in the Postman Docs.

| Syntax | Who defines it | Value |
|--------|----------------|-------|
| `{{baseUrl}}` | You (collection, environment or global variable) | Whatever you set. It stays the same until you change it |
| `{{$guid}}` | Postman (built-in) | A brand new value on every send |

You'll use these in this module:

| Variable | Example output |
|----------|----------------|
| `{{$guid}}` | `611c2e81-2ccb-42d8-9ddc-2d0bfa65c1b4` |
| `{{$timestamp}}` | `1732190400` (Unix seconds) |
| `{{$isoTimestamp}}` | `2026-11-21T10:15:30.000Z` |
| `{{$randomFullName}}` | `Melba Kshlerin` |
| `{{$randomEmail}}` | `Kaci.Jacobson@yahoo.com` |
| `{{$randomInt}}` | `742` (between 0 and 1000) |

Try them in a URL and a header:

1. In the **User Lifecycle** collection, click **Add a request** and name it **Echo Dynamic Values**.
2. Set the method to **GET** and enter this URL:

   ```
   https://postman-echo.com/get?requestId={{$guid}}&sentAt={{$timestamp}}
   ```

3. Open the **Headers** tab and add a header with key `X-Trace-Id` and value `{{$randomUUID}}`.
4. Click **Send**. In the response, find `args.requestId`, `args.sentAt` and `headers.x-trace-id`. Each holds a generated value.
5. Click **Send** again. Every value changes.
6. Click **Save**.

**Tip:** Type `{{$` in the URL bar, a body or a header to see autocomplete suggestions for every dynamic variable.

**Validation:** A GET request named "Echo Dynamic Values" exists in the "User Lifecycle" collection. Its URL contains `{{$guid}}` and it has a header whose value contains a `{{$...}}` dynamic variable.

## Part 2: Seed Realistic Request Payloads

Use dynamic variables in a JSON body to create a unique user on every send.

### Step 4: Build a Create User Request

A hardcoded payload breaks when you send it twice, because a real API rejects the duplicate email or ID. Dynamic variables make every request unique, so you can send it as often as you like.

1. In the **User Lifecycle** collection, add a new request named **Create User**.
2. Set the method to **POST** and the URL to:

   ```
   https://postman-echo.com/post
   ```

3. Open the **Body** tab, select **raw**, and choose **JSON** from the dropdown.
4. Paste this body:

   ```json
   {
     "id": "{{$guid}}",
     "name": "{{$randomFullName}}",
     "email": "{{$randomEmail}}",
     "age": {{$randomInt}},
     "createdAt": "{{$isoTimestamp}}"
   }
   ```

5. Click **Send**. Expect `200 OK`. The `json` field in the response shows the values Postman generated.
6. Send it a few more times and watch every field change, then click **Save**.

**Note:** `age` has no quotes because `{{$randomInt}}` produces a number. Postman may underline it as invalid JSON in the editor. That's fine, because it's valid once the value is filled in.

**Validation:** A POST request named "Create User" exists in the "User Lifecycle" collection with a raw JSON body that uses at least four different `{{$...}}` dynamic variables, including `{{$guid}}`, `{{$randomEmail}}`, and `{{$isoTimestamp}}`.

## Part 3: Reuse Generated Values Across Requests

A dynamic variable generates a *new* value every time it appears, so `{{$guid}}` in one request never matches `{{$guid}}` in the next. To reuse a value, generate it once, store it in a collection variable and reference that variable instead.

### Step 5: Generate Values Once With replaceIn()

A **Before request** script runs before the request is sent. In a script, `pm.variables.replaceIn()` turns a dynamic variable into a real value you can store. You'll generate the user's ID, name and email once and save them as collection variables.

1. Open the **Create User** request, click the **Scripts** tab, then select **Before request**.
2. Add this script:

   ```javascript
   // Generate each value once and store it for later requests
   pm.collectionVariables.set("userId", pm.variables.replaceIn("{{$guid}}"));
   pm.collectionVariables.set("userName", pm.variables.replaceIn("{{$randomFullName}}"));
   pm.collectionVariables.set("userEmail", pm.variables.replaceIn("{{$randomEmail}}"));
   ```

3. Open the **Body** tab and replace the body with this. The first three values now use your own variables, so they have no `$`:

   ```json
   {
     "id": "{{userId}}",
     "name": "{{userName}}",
     "email": "{{userEmail}}",
     "age": {{$randomInt}},
     "createdAt": "{{$isoTimestamp}}"
   }
   ```

4. Click **Send**, then click the **User Lifecycle** collection and open its **Variables** tab. `userId`, `userName` and `userEmail` hold the same values as the response.
5. Click **Save** on the request.

**Validation:** The "Create User" request has a Before request script that calls `pm.variables.replaceIn` and `pm.collectionVariables.set` for `userId`, and its body references `{{userId}}`.

### Step 6: Capture a Value From the Response

Real APIs usually assign IDs on the server, so you capture them from the response. An **After response** script runs once the response arrives. You'll read the ID from the response, store it and add tests that prove the round trip worked.

1. In the **Create User** request, open **Scripts** → **After response**.
2. Add this script:

   ```javascript
   const body = pm.response.json().json;

   pm.test("User was created", function () {
       pm.response.to.have.status(200);
   });

   pm.test("Response email matches the generated email", function () {
       pm.expect(body.email).to.eql(pm.collectionVariables.get("userEmail"));
   });

   // Save the ID returned by the API for the next requests
   pm.collectionVariables.set("createdUserId", body.id);
   ```

3. Click **Send**. In the response pane, open the **Test Results** tab. Both tests pass.
4. Open the collection's **Variables** tab. `createdUserId` now holds the ID from the response. Click **Save**.

**Validation:** The "Create User" request has an After response script that contains at least one `pm.test` call and calls `pm.collectionVariables.set` with `createdUserId`.

### Step 7: Read the User Back

The values from **Create User** now flow into a different request. This is how you chain requests without copying and pasting IDs.

1. Add a new request to **User Lifecycle** named **Get User**.
2. Set the method to **GET** and the URL to:

   ```
   https://postman-echo.com/get?userId={{createdUserId}}&email={{userEmail}}
   ```

3. Open **Scripts** → **After response** and add:

   ```javascript
   const args = pm.response.json().args;

   pm.test("Fetched the user created earlier", function () {
       pm.expect(args.userId).to.eql(pm.collectionVariables.get("createdUserId"));
       pm.expect(args.email).to.eql(pm.collectionVariables.get("userEmail"));
   });
   ```

4. Click **Send**. In the response pane, open the **Test Results** tab. The test passes, using the same ID and email that **Create User** generated. Click **Save**.

**Tip:** If the test fails with `expected undefined`, send **Create User** first. `createdUserId` is only set after it runs.

**Validation:** A GET request named "Get User" exists in the "User Lifecycle" collection. Its URL contains `{{createdUserId}}` and it has an After response script with at least one `pm.test` call.

### Step 8: Update the User With Fresh Data

Reused and dynamic values work well together. Keep the stable ID and generate a fresh value for the field you're changing.

1. Add a new request named **Update User**.
2. Set the method to **PATCH** and the URL to:

   ```
   https://postman-echo.com/patch
   ```

3. In **Body** → **raw** → **JSON**, paste:

   ```json
   {
     "id": "{{createdUserId}}",
     "name": "{{$randomFullName}}",
     "updatedAt": "{{$isoTimestamp}}"
   }
   ```

4. Open **Scripts** → **After response** and add:

   ```javascript
   const body = pm.response.json().json;

   pm.test("Updated the same user", function () {
       pm.expect(body.id).to.eql(pm.collectionVariables.get("createdUserId"));
   });

   pm.test("Name changed", function () {
       pm.expect(body.name).to.not.eql(pm.collectionVariables.get("userName"));
   });
   ```

5. Click **Send**. In the response pane, open the **Test Results** tab. Both tests pass. Click **Save**.

**Validation:** A PATCH request named "Update User" exists in the "User Lifecycle" collection. Its body references both `{{createdUserId}}` and at least one `{{$...}}` dynamic variable, and it has an After response script with at least one `pm.test` call.

## Part 4: Trigger Requests Automatically

So far you've clicked **Send** on each request yourself. With `pm.execution.runRequest()`, a script can send another saved request from your collection. Here, **Create User** will trigger a welcome email as soon as it finishes.

### Step 9: Build a Send Welcome Email Request

In a real app, creating a user often kicks off follow-up work, like a welcome email. First you'll build that follow-up as a normal saved request. It reuses the stored user values and generates its own message ID and timestamp.

1. Add a new request to **User Lifecycle** named **Send Welcome Email**.
2. Set the method to **POST** and the URL to:

   ```
   https://postman-echo.com/post
   ```

3. In **Body** → **raw** → **JSON**, paste:

   ```json
   {
     "messageId": "{{$guid}}",
     "to": "{{userEmail}}",
     "userId": "{{createdUserId}}",
     "subject": "Welcome, {{userName}}!",
     "sentAt": "{{$isoTimestamp}}"
   }
   ```

4. Click **Send**. Expect `200 OK`, with the email and ID from your last **Create User** run in the `json` field.
5. Click **Save**.

**Validation:** A POST request named "Send Welcome Email" exists in the "User Lifecycle" collection. Its body references `{{userEmail}}` and `{{createdUserId}}` and uses at least one `{{$...}}` dynamic variable.

### Step 10: Trigger It From Create User

Now make **Create User** run **Send Welcome Email** on its own. [`pm.execution.runRequest()`](https://learning.postman.com/docs/tests-and-scripts/write-scripts/postman-sandbox-reference/pm-execution/) sends a saved request and returns a Promise, so add `await` to get the response. The triggered request reads `{{userEmail}}` and `{{createdUserId}}` from the collection variables, so the email goes to the user you just created.

1. Open **Create User** → **Scripts** → **After response**.
2. Add this at the **end** of the existing script:

   ```javascript
   // Automatically send the welcome email for the user just created
   const emailResponse = await pm.execution.runRequest("<send-welcome-email-request-id>");

   pm.test("Welcome email was sent to the new user", function () {
       pm.expect(emailResponse.code).to.eql(200);
       const email = emailResponse.json().json;
       pm.expect(email.to).to.eql(pm.collectionVariables.get("userEmail"));
       pm.expect(email.userId).to.eql(pm.collectionVariables.get("createdUserId"));
   });
   ```

3. Replace `<send-welcome-email-request-id>`, keeping the quotes. Start typing **Send Welcome Email** between the quotes and pick it from the autocomplete dropdown, which lists the requests in your collection. You don't need to look up an ID.
4. Click **Send** on **Create User** once. In the response pane, open the **Test Results** tab. All three tests pass, including **Welcome email was sent to the new user**.
5. Click **Console** in the bottom-left footer of Postman. It lists two requests: the `POST` to `/post` for **Create User**, then the triggered **Send Welcome Email**. Click **Save**.

**Tip:** You can also copy the ID yourself. Open **Send Welcome Email** and click the **Info** icon in the right sidebar, then click **Copy request ID**. If you can't see the right sidebar, it's collapsed, so expand it from the right edge of the window first.

**Tip:** To override variables for just that run, pass a second argument: `pm.execution.runRequest(id, { variables: { userEmail: "someone@example.com" } })`.

**Note:** Each script can call `pm.execution.runRequest()` up to 10 times. Request IDs change when you export and re-import a collection, so update them afterwards.

**Validation:** The "Create User" request has an After response script that calls `pm.execution.runRequest` and contains a `pm.test` that checks the triggered request's response.

### Step 11: Run the Whole Workflow

Every run generates new data, so you can repeat the whole workflow as often as you like without collisions. The Collection Runner sends your requests in order, and **Create User** still triggers the welcome email on its own.

1. In the left sidebar, hover over the **User Lifecycle** collection, click **⋯** → **Run** to open the Collection Runner.
2. The requests run in the order you created them. In the request list, **uncheck Send Welcome Email**. **Create User** already triggers it, so leaving it checked sends a duplicate email.
3. Set **Iterations** to **3** and click **Start run**.
4. Confirm every test passes in all three iterations, including **Welcome email was sent to the new user**.
5. Expand **Create User** in two different iterations and compare the request bodies. Each iteration used a different ID, name and email, and each welcome email went to that iteration's user.

**Tip:** If **Get User** or **Update User** fails in the first iteration, check that **Create User** runs before them. They depend on the variables it sets.

**Validation:** [MANUAL] Learner confirms the collection ran for 3 iterations with all tests passing, including the triggered welcome email test, and different generated data in each iteration.

## Part 5: Where to Go Next

Dynamic variables are useful well beyond a create, read and update demo.

### Step 12: Explore More Uses of Dynamic Variables

Here are three ways to use them in your own projects.

| Use case | How dynamic variables help |
|----------|----------------------------|
| **Randomized test seeding** | Run a collection for many iterations to fill a dev or staging database with unique users, orders or products. See [Collection runs](https://learning.postman.com/docs/collections/running-collections/intro-to-collection-runs/). |
| **Mixing with data files** | Use a CSV or JSON file for the fields that must be specific, and dynamic variables for everything else. See [Data files](https://learning.postman.com/docs/collections/running-collections/working-with-data-files/). |
| **Mock servers** | Use dynamic variables in an example response body so a mock returns different data on each call. See [Generate dynamic responses](https://learning.postman.com/docs/design-apis/mock-apis/mock-servers/generate-dynamic-responses). |

Reference docs:

- [Dynamic variables list](https://learning.postman.com/docs/tests-and-scripts/write-scripts/variables-list/): every `{{$...}}` variable Postman supports
- [Variables in Postman](https://learning.postman.com/docs/sending-requests/variables/variables/): scopes and precedence
- [`pm.variables` reference](https://learning.postman.com/docs/tests-and-scripts/write-scripts/postman-sandbox-reference/pm-variables/): including `replaceIn()`

Open the dynamic variables list, pick one variable you haven't used yet, then click **Done**.

**Validation:** [MANUAL] Learner confirms they reviewed the additional resources.
