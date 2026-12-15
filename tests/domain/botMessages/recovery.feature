@botMessageRecovery
Feature: Recover delegated research results without duplicate delivery
  Background:
    Given a recipient completed the museum research request

  Scenario: A queued result survives a lost delivery acknowledgement
    Given the sender has no result and delivery acknowledgements cannot be saved
    When result delivery stops before acknowledgement
    Then the sender has one queued result but delivery is still in progress
    When the bot message service restarts and recovers
    Then recovery acknowledges the original queued result
    When the service checks delivery again before and after another recovery
    Then the original result remains consumed without any duplicate turn

  Scenario Outline: Retry delivery only after definite non-admission
    Given the next result submission encounters <failure>
    When the service attempts to deliver the research result
    Then delivery is "<initial>" with the research intact and no result turn
    When the bot message service recovers and checks delivery twice
    Then delivery is "<final>" with <results> queued results and <attempts> total turn submissions

    Examples:
      | failure                        | initial   | final     | results | attempts |
      | a definite rejection           | pending   | consumed  | 1       | 3        |
      | an ambiguous transport failure | uncertain | uncertain | 0       | 2        |
