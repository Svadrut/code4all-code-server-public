# Lesson 11

## Vocabulary

| Word | Meaning |
| --- | --- |
| problem statement | A clear description of the need to address |
| audience | The people who will use or experience the program |
| success criterion | A specific condition that shows the project works |
| decomposition | Breaking a large problem into smaller tasks |
| prototype | An early working version used to learn and test |

## Examples

### 1. Define a small project

For a homework-session helper:

- Problem: students lose track of tasks.
- Audience: one student.
- Success criteria: accept at least three tasks, show them in order, mark one complete, and display progress.

Break the project into input, storage, display, update, and testing.

### 2. Build a prototype

```python
tasks = []
tasks.append("Read chapter 4")
tasks.append("Finish worksheet")

for i in range(len(tasks)):
    print(i + 1, tasks[i])
```

This prototype handles storage and display. User input and completion tracking can come later.

## Individual practice

Choose one project: a quiz game, habit tracker, study timer, number guessing game, text adventure, or a teacher-approved idea. Write the problem, audience, three to five success criteria, and task list. Build a prototype with input and output plus at least one condition, loop, or function.
