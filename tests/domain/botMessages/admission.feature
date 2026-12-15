@botMessageAdmission
Feature: Admit bot messages for the current sender generation
  Background:
    Given a working sender with a recipient and a specialist

  Scenario Outline: Reject stale work during <lookup>
    Given a delegation paused during <lookup>
    When the sender generation changes before the lookup returns
    Then the stale delegation is rejected without reserving or admitting work
    When the sender retries the delegation
    Then only the new generation reserves and admits the delegation

    Examples:
      | lookup               |
      | recipient lookup     |
      | active source lookup |

  Scenario: Deduplicate research only within one sender generation
    Given the sender has delegated museum research
    When the sender repeats the museum request
    Then the sender receives the original message ID
    When the next sender generation repeats the museum request
    Then each generation has its own research message tree

  Scenario: Roll back all recipients when one continuation reservation fails
    Given the specialist cannot reserve a continuation for a two-recipient delegation
    When the sender delegates both topics
    Then neither the delegation nor any recipient work is committed
    When the reservation succeeds and the sender retries twice
    Then both retries return the same complete delegation tree
