@behavior @dom @interaction
Feature: Conversation actions

  Scenario: Picks and drops attachments, submits an image, and keeps it after rejection
    When I submit dropped and selected attachments
    Then Matato picks and drops attachments, submits an image, and keeps it after rejection

  Scenario Outline: I submit a prompt in a <case> conversation
    When I submit a prompt in a "<case>" conversation
    Then the submission appears immediately and reconciles without reloading

    Examples:
      | case    |
      | settled |
      | working |

  Scenario: Keeps a starting prompt in the transcript without duplicating it in the queue
    When I submit while the first turn starts
    Then Matato keeps a starting prompt in the transcript without duplicating it in the queue

  Scenario: Preserves the latest edited draft after rejection and retries that draft
    When I retry after editing a rejected draft
    Then Matato preserves the latest edited draft after rejection and retries that draft

  Scenario: Removes optimistic feedback and restores the submitted draft when Pi rejects it
    When Pi rejects an optimistic submission
    Then Matato removes optimistic feedback and restores the submitted draft when Pi rejects it

  Scenario: Shows a live Pi rejection after HTTP acceptance and lets the user retry
    When Pi rejects a prompt after HTTP acceptance
    Then Matato shows a live Pi rejection after HTTP acceptance and lets the user retry

  Scenario Outline: I retry an attachment after <case>
    When I retry an attachment after "<case>"
    Then the retry keeps the original file and clean text

    Examples:
      | case                  |
      | notes.txt, HTTP first |
      | notes.txt, Pi first   |
      | map.png, Pi first     |

  Scenario: Recovers a rejected document alongside a newer draft only once across conversation switches
    When I switch conversations with a rejected document
    Then Matato recovers a rejected document alongside a newer draft only once across conversation switches

  Scenario: Reconciles a repeated prompt against new history, not an older identical message
    When a repeated prompt appears in fresh history
    Then Matato reconciles a repeated prompt against new history, not an older identical message

  Scenario Outline: the transcript echoes a capped <case> submission
    When the transcript echoes a capped "<case>" submission
    Then the capped echo allows later sends

    Examples:
      | case               |
      | settled text       |
      | working Unicode    |
      | working attachment |

  Scenario: Blocks image queue editing and warns that an abort only restores text
    When I edit and abort a queued image
    Then Matato blocks image queue editing and warns that an abort only restores text

  Scenario: Warns about reattachment when Pi rejects an admitted image follow-up
    When Pi rejects an admitted image follow-up
    Then Matato warns about reattachment when Pi rejects an admitted image follow-up

  Scenario: Edits a queued turn through the API and returns focus to the latest draft
    When I edit a queued turn from the conversation
    Then Matato edits a queued turn through the API and returns focus to the latest draft

  Scenario: Answers an extension dialog once and restores composer focus after refresh removes it
    When I answer a dialog during a refresh
    Then Matato answers an extension dialog once and restores composer focus after refresh removes it
