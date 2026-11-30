# Prayer Team

A place where members of a **Church** gather **Prayer Requests**, including those people send in by email, and pray for them together with their **Team**.

## Language

**Church**:
The top-level community that **Teams** belong to. Every Church starts with one default **Team**.
_Avoid_: Organization, tenant, congregation

**Account**:
A person's email-and-password login. It becomes a **Member** by joining a **Church** through an **Invite Link** or **Email Invite**; leaving or being removed ends the membership but keeps the Account.
_Avoid_: User, profile

**Member**:
A person who belongs to exactly one **Church** and to one or more of its **Teams**. Not interchangeable with **Account**: an Account may belong to no Church.
_Avoid_: User, congregant

**Former member**:
How the app credits what a **Member** wrote after they left, were removed (from the **Church**, or from one **Team** for what they wrote there), or deleted their **Account**: no name, and nothing that leads back to them. Their **Prayer Requests**, **Updates** and **Comments** stay with the **Team**, and those **Prayer Requests** are **Archived**, except ones posted for a **Submitter**. Rejoining makes a new **Member**, never linked to the old content.
_Avoid_: Deleted user, anonymous, ex-member

**Church Admin**:
A **Member** who manages their **Church**: creates **Teams**, assigns and removes **Members**, removes **Prayer Requests** and **Comments**, and shares each **Team**'s **Weekly Summary**. Can see the **Prayer Requests** of every **Team** in the **Church**.
_Avoid_: Administrator, owner, leader

**Rejoin bar**:
What a **Church Admin**'s removal of a **Member** leaves behind: their email address, kept out of that **Church** until a **Church Admin** lifts it. While it stands, the address can't be sent an **Email Invite** or join the **Church**. Lifting it restores nothing; they rejoin as a new **Member**. Leaving the **Church** by choice leaves no bar.
_Avoid_: Ban, blocklist

**Platform Admin**:
The operator of the service, who creates **Churches**, appoints and replaces their **Church Admins**, and handles **Reports** that reach them. A Platform Admin is an **Account** that is not a **Member** of any **Church**, and sees a **Church**'s content only through **Reports**.
_Avoid_: Superuser, administrator

**Invite Link**:
A link a **Church Admin** shares so a new person can join the **Church**, landing in its default **Team**.
_Avoid_: Invite code, signup link

**Email Invite**:
An invitation a **Church Admin** sends to one person's email address; they join the **Church**'s default **Team** using that address. A **Platform Admin** uses one to appoint a new **Church**'s first **Church Admin**.
_Avoid_: Invitation, invite code

**Team**:
A group within a **Church** whose members can see and pray for each other's **Prayer Requests**. Only an administrator can create one.
_Avoid_: Group, circle

**Prayer Request**:
Something a **Team** is asked to pray for, posted by its **Requester** either for themselves or for a **Submitter**. In the app, only **Members** of the **Team** it was posted in can see it, but it also goes out in that **Team**'s **Weekly Summary**. It can be marked **Answered** and later becomes **Archived**.
_Avoid_: Prayer, post, request

**Requester**:
The **Member** who posted a **Prayer Request** and manages it: adds its **Updates**, marks it **Answered**, and archives it. This holds even when they posted it for a **Submitter**. If they leave, the **Church Admins** take over managing the **Prayer Requests** they posted for **Submitters**.
_Avoid_: Author, poster, owner

**Submitter**:
A person who sends a prayer to the **Church** by email, which a **Member** then posts as a **Prayer Request** for them. A Submitter is not a **Member**. They may give a name and email address, or no name, which makes them anonymous.
_Avoid_: Requester, sender, guest

**Weekly Summary**:
A **Team**'s **Prayer Requests** that were posted, given an **Update**, or marked **Answered** in the last seven days, each listed with its **Requester** and, when there is one, its **Submitter**. A **Church Admin** shares it with people who don't use the app. It leaves out **Comments**.
_Avoid_: Digest, newsletter, report

**Answered**:
The state of a **Prayer Request** whose requester has marked it as answered.

**Archived**:
The read-only state a **Prayer Request** enters after a **Church**-wide period set by a **Church Admin**; it no longer takes **Prayed Marks** or **Comments** unless its requester un-archives it. After the **Church**'s retention period, also set by a **Church Admin**, it is deleted along with its **Updates**, **Comments**, and **Prayed Marks**.
_Avoid_: Expired, closed, purged

**Update**:
News the requester adds to their own **Prayer Request**, shown prominently and distinct from **Comments**.
_Avoid_: Reply, status

**Following**:
A **Member**'s interest in a **Prayer Request** they posted, left a **Prayed Mark** on, or **Comment**ed on, which keeps them told of its **Updates**, **Comments**, and **Answered**. A Member may unfollow, and doing so stops automatic re-following.
_Avoid_: Subscribing, watching

**Comment**:
A reply any **Member** of the **Team**, including the requester, adds to a **Prayer Request**.
_Avoid_: Reply, message, Update

**Prayed Mark**:
A record that a **Member** prayed for a **Prayer Request**; one **Member** may leave many on the same request, and none can be taken back.
_Avoid_: Prayer, like, pledge

**Report**:
A **Member** flagging a **Prayer Request**, **Update**, **Comment**, or another **Member** as inappropriate. It goes to their **Church Admins**, or to the **Platform Admin** when it concerns a **Church Admin** or goes unhandled too long.
_Avoid_: Flag, complaint

**Block**:
A **Member**'s choice to hide another **Member**'s **Prayer Requests** and **Comments** from themselves.
_Avoid_: Ban

**Mute**:
A **Member**'s choice not to be interrupted by push notifications about new **Prayer Requests** in one of their **Teams**. Unlike a **Block**, it hides nothing: the requests still appear, and still show in their notification list.
_Avoid_: Silence, snooze, Block
