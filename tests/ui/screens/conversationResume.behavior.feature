@behavior @dom @interaction
Feature: Conversation resume

  Scenario: Keeps an accepted message in Up next, not the editor, after an interrupted run
    When I resume after an interrupted accepted prompt
    Then Matato keeps an accepted message in Up next, not the editor, after an interrupted run

  Scenario: Confirms a resumed prompt even if older work starts before the queue update arrives
    When older work starts before a resumed queue update
    Then Matato confirms a resumed prompt even if older work starts before the queue update arrives
