@behavior @dom @interaction
Feature: Context sidebar

  Scenario: Keeps bot save and delete confirmation labels visible on desktop in the compact sidebar
    When I open bot confirmation controls in a compact sidebar
    Then Matato keeps bot save and delete confirmation labels visible on desktop in the compact sidebar
