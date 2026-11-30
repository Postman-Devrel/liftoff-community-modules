**AUTHOR:** Fixture Author (@fixture-author)
**OUTCOME:** A Postman workspace with a collection that calls the Postman Echo API.

# Good Fixture Module

Create a workspace and a collection that calls the Postman Echo API, then run it. This fixture is used by the tooling tests.

## Part 1: Get Set Up

Set up the workspace you'll use for the rest of this module.

### Step 1: Create a Workspace

A dedicated workspace keeps everything you build in this module in one place, so it's easy to find and easy to check.

1. Open the **Postman desktop app** ([download Postman](https://www.postman.com/downloads/) if you don't have it).
2. Click **Workspaces** in the top navigation → **Create**.
3. In **Workspace name**, enter your name followed by the module name, e.g. *Alex - My Module*:

```text-editable
[your name] - My Module
```

4. For **Who can access**, choose **Only you and invited people**. **Internal** is already selected.
5. Leave the template on **Blank workspace**, then click **Create Workspace**.

**Validation:** A workspace named "<name> - My Module" exists and was created by the current user.

### Step 2: Explore the Workspace

Before you build anything, take a minute to learn where things live. This step is self-reported, because there's nothing in the Postman API to check.

1. Open the workspace you just created.
2. Find **Collections**, **Environments** and **History** in the left sidebar.
3. Click **Done** when you're ready to move on.

**Validation:** [MANUAL] Learner confirms they explored the workspace.

## Part 2: Build Something

Build and run a collection against Postman Echo.

### Step 3: Build the Collection

Collections hold your saved requests. You'll create one and send your first request.

1. In the left sidebar, click **Collections** → **+**.
2. Name the collection **My First Collection**.
3. Add a **GET** request with this URL:

```
https://postman-echo.com/get
```

4. Click **Send** and confirm you see a **200 OK** response.
5. Click **Save**.

**Validation:** A collection named "My First Collection" exists in the workspace with a GET request to postman-echo.com.

### Step 4: Run the Collection

Running a collection sends every request in it and checks the results in one go.

1. Hover over **My First Collection**, click **⋯** → **Run**.
2. Click **Run My First Collection**.
3. Confirm every request returns **200 OK**.

**Validation:** [MANUAL] Learner confirms the collection run passed.
