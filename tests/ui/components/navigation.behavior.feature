@behavior @dom @interaction
Feature: Navigation

  Scenario: Cancels then confirms direct automation deletion and explains conversation preservation
    When I cancel and then confirm automation removal
    Then Matato cancels then confirms direct automation deletion and explains conversation preservation

  Scenario: Does not delete an already deleted automation while the catalog refresh is delayed
    When I repeat deletion before a catalog refresh
    Then Matato does not delete an already deleted automation while the catalog refresh is delayed

  Scenario: Keeps an automation available for retry when deletion fails
    When automation removal fails in navigation
    Then Matato keeps an automation available for retry when deletion fails

  Scenario: Create a category in the sidebar
    When I submit a category name with surrounding spaces
    Then the sidebar lists the trimmed category and closes the editor
