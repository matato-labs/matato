@behavior @dom @interaction
Feature: Browser panel resizing

  Scenario: Resizes Browser by keyboard beyond Details limits and constrains it after viewport shrink
    When I resize Browser by keyboard and shrink the viewport
    Then Matato resizes Browser by keyboard beyond Details limits and constrains it after viewport shrink
